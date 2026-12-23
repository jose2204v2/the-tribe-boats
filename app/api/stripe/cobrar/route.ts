import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type Stripe from 'stripe';
import { createAdminClient } from '@/utils/supabase-admin';
import { CUENTA_PLATAFORMA, esCuentaPlataforma, getStripe } from '@/utils/stripe';
import { finalizarReservaSiPagada } from '@/utils/stripe-pagos';
import { limitar, obtenerIp } from '@/utils/rate-limit';
import { versionTerminos } from '@/utils/terminos';

/**
 * Cobro de la página de pago única (v3 §5.1–§5.2 y §6.1–§6.3).
 *
 * Orden obligatorio del flujo:
 *   1. Validar que la propuesta sigue vigente (TBC activo) y leer las líneas con
 *      `desglose_propuesta`. Sin TBC no se cobra.
 *   2. Cobrar en Stripe: un único PaymentMethod clonado a cada cuenta conectada
 *      como **direct charge**; la tasa se retiene como `application_fee_amount`.
 *   3. Solo si TODOS los cargos han ido bien, `confirmar_pago_propuesta` crea en
 *      una transacción la reserva `confirmada`, sus `lineas_reserva`, los `pagos`
 *      completados, la franja `reservado`, la propuesta `aceptada` y la comisión
 *      pendiente.
 *
 * Si un cargo falla (o el cliente nunca paga) NO se crea reserva: lo ya cobrado
 * se reembolsa y el TBC expira por su cuenta (`liberar_tbc_expirados`).
 *
 * **3D Secure** (tarjetas europeas reales): los PaymentIntent se crean con
 * `payment_method_types: ['card']` y `confirm: true`, sin `allow_redirects:
 * 'never'`. Si alguno queda en `requires_action`, el endpoint responde con su
 * `client_secret` para que `PagoUnico.tsx` complete la autenticación del banco; la
 * segunda llamada reenvía los PaymentIntents ya autenticados en
 * `intentosCompletados` y solo entonces se confirma la propuesta (sin recobrar).
 */

export const runtime = 'nodejs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const bodySchema = z.object({
  propuestaId: z.string().regex(UUID_RE, 'Propuesta inválida'),
  paymentMethodId: z
    .string()
    .regex(/^pm_[A-Za-z0-9]+$/, 'Método de pago inválido (PaymentMethod de Stripe)'),
  setupIntentId: z
    .string()
    .regex(/^seti_[A-Za-z0-9]+$/, 'SetupIntent inválido'),
  // TRLGDCU (Fase 15): aceptación previa y auditable de condiciones.
  aceptaTerminos: z.literal(true, 'Debes aceptar las condiciones de contratación para pagar'),
  /**
   * Segunda vuelta tras completar 3D Secure en el navegador: PaymentIntents ya
   * autenticados por el banco que solo hay que verificar y confirmar.
   */
  intentosCompletados: z
    .array(
      z.object({
        paymentIntentId: z.string().regex(/^pi_[A-Za-z0-9]+$/, 'PaymentIntent inválido'),
        // Cuenta Connect (`acct_…`) o la marca del modo cobro directo (0043).
        stripeAccount: z
          .string()
          .regex(new RegExp(`^(acct_[A-Za-z0-9]+|${CUENTA_PLATAFORMA})$`), 'Cuenta de cobro inválida'),
      })
    )
    .max(10)
    .optional(),
});

/** Estados de reserva en los que la propuesta ya está pagada. */
const ESTADOS_CONFIRMADOS = ['confirmada', 'en_curso', 'completada', 'pagada'];

type LineaDesglose = {
  tipo: string;
  empresa_cobradora_id: string | null;
  empresa_nombre: string;
  concepto: string;
  importe: number;
};

type Grupo = {
  cuenta: string;
  empresaId: string;
  empresaNombre: string;
  tipos: string[];
  importe: number;
  esPrimario: boolean;
};

type Cobro = {
  grupo: Grupo;
  pi: Stripe.PaymentIntent;
  cloneId: string;
  comisionStripe: number | null;
  chargeId: string | null;
};

/** Entrada de `p_pagos` de `confirmar_pago_propuesta` (una por línea). */
type PagoPropuesta = {
  tipo: string;
  amount: number;
  stripe_payment_intent_id: string;
  application_fee: number | null;
  comision_stripe: number | null;
  stripe_ids: Record<string, string | null>;
};

type IntentoAuditoria = {
  empresaId: string | null;
  cuenta: string | null;
  piId: string | null;
  importe: number;
  estado: 'pendiente' | 'fallido' | 'reembolsado';
  motivo: string;
};

/**
 * Autenticación 3D Secure que el navegador debe completar con
 * `stripe.handleNextAction({ clientSecret, stripeAccount })`.
 */
type AccionAutenticacion = {
  paymentIntentId: string;
  clientSecret: string;
  stripeAccount: string;
  empresa: string;
  importe: number;
};

/** PaymentIntent ya autenticado que el navegador devuelve para finalizar. */
type IntentoCompletado = { paymentIntentId: string; stripeAccount: string };

const redondear = (valor: number) => Math.round(valor * 100) / 100;

const mensajeError = (error: unknown) =>
  error instanceof Error ? error.message : 'Error desconocido al procesar el pago.';

const errorJson = (error: string, status: number, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ ok: false, error, ...extra }, { status });

/** Reembolsa los cargos ya realizados (idempotente por PaymentIntent). */
async function reembolsarCobros(stripe: Stripe, cobros: Cobro[]) {
  for (const cobro of cobros) {
    try {
      await stripe.refunds.create(
        { payment_intent: cobro.pi.id },
        esCuentaPlataforma(cobro.grupo.cuenta)
          ? { idempotencyKey: `reembolso-${cobro.pi.id}` }
          : { stripeAccount: cobro.grupo.cuenta, idempotencyKey: `reembolso-${cobro.pi.id}` }
      );
    } catch {
      // Si el reembolso falla queda para revisión manual; se deja rastro en `pagos`.
    }
  }
}

/**
 * Deja constancia de los intentos que no llegaron a confirmar la propuesta.
 * Se guardan con `reserva_id = NULL` porque, por diseño, todavía no existe
 * reserva: la propuesta no se convierte en reserva hasta que se cobra del todo.
 */
async function registrarIntentos(
  admin: ReturnType<typeof createAdminClient>,
  propuestaId: string,
  intentos: IntentoAuditoria[]
) {
  if (intentos.length === 0) return;

  await admin.from('pagos').insert(
    intentos.map((intento) => ({
      reserva_id: null,
      linea_id: null,
      empresa_cobradora_id: intento.empresaId,
      type: 'deposito' as const,
      method: 'stripe' as const,
      amount: intento.importe,
      status: intento.estado,
      stripe_payment_intent_id: intento.piId,
      stripe_ids: {
        account: intento.cuenta,
        propuesta_id: propuestaId,
        motivo: intento.motivo,
      },
    }))
  );
}

/**
 * Construye el array `p_pagos` (una entrada por línea) a partir de los cargos
 * realizados. La tasa de plataforma viaja como `application_fee` dentro del
 * cargo primario (v3 §6.2) y se registra en su propia línea. En modo cobro
 * directo (0043) no existe `application_fee`: el importe entra íntegro en la
 * cuenta maestra y la tasa se registra con `application_fee = null`.
 */
function construirPagos(
  cobros: Cobro[],
  lineasCobrables: LineaDesglose[],
  lineasTasa: LineaDesglose[],
  tasaTotal: number,
  cobroDirecto: boolean
): PagoPropuesta[] {
  const pagos: PagoPropuesta[] = [];
  const primario = cobros.find((cobro) => cobro.grupo.esPrimario) ?? cobros[0];
  const tasaRetenida = cobroDirecto ? 0 : tasaTotal;

  for (const cobro of cobros) {
    const tipoPrimario = cobro.grupo.tipos.includes('barco') ? 'barco' : cobro.grupo.tipos[0];

    for (const tipo of cobro.grupo.tipos) {
      const linea = lineasCobrables.find((candidata) => candidata.tipo === tipo);
      if (!linea) continue;

      const esPrimaria = cobro.grupo.esPrimario && tipo === tipoPrimario;

      pagos.push({
        tipo,
        amount: linea.importe,
        stripe_payment_intent_id: cobro.pi.id,
        application_fee: esPrimaria && tasaRetenida > 0 ? tasaRetenida : null,
        comision_stripe: esPrimaria ? cobro.comisionStripe : null,
        stripe_ids: {
          account: cobro.grupo.cuenta,
          payment_intent: cobro.pi.id,
          charge: cobro.chargeId,
          payment_method: cobro.cloneId,
        },
      });
    }
  }

  for (const linea of lineasTasa) {
    pagos.push({
      tipo: linea.tipo,
      amount: linea.importe,
      stripe_payment_intent_id: primario.pi.id,
      application_fee: tasaRetenida > 0 ? tasaRetenida : null,
      comision_stripe: null,
      stripe_ids: {
        account: primario.grupo.cuenta,
        payment_intent: primario.pi.id,
        nota: cobroDirecto ? 'cobro_directo' : 'application_fee',
      },
    });
  }

  return pagos;
}

/**
 * Reconstruye los cargos cuyo 3D Secure ya se ha completado en el navegador.
 *
 * Verifica que cada PaymentIntent pertenece a esta propuesta, a uno de los
 * grupos de cobro esperados y por el importe exacto del desglose. Así la segunda
 * vuelta del endpoint no puede confirmar una reserva con cargos ajenos ni con
 * importes manipulados.
 */
async function recuperarCobrosAutenticados(
  stripe: Stripe,
  intentos: IntentoCompletado[],
  grupos: Grupo[],
  propuestaId: string
): Promise<Cobro[]> {
  const cobros: Cobro[] = [];

  for (const intento of intentos) {
    const pi = await stripe.paymentIntents.retrieve(
      intento.paymentIntentId,
      { expand: ['latest_charge.balance_transaction'] },
      esCuentaPlataforma(intento.stripeAccount) ? {} : { stripeAccount: intento.stripeAccount }
    );

    if (pi.metadata?.propuesta_id !== propuestaId) {
      throw new Error('La autenticación del banco no corresponde a esta propuesta.');
    }

    const grupo = grupos.find(
      (candidato) =>
        candidato.empresaId === pi.metadata?.empresa_cobradora_id &&
        candidato.cuenta === intento.stripeAccount
    );

    if (!grupo) {
      throw new Error('La autenticación del banco no corresponde a ninguna línea cobrable.');
    }
    if (cobros.some((cobro) => cobro.grupo.empresaId === grupo.empresaId)) {
      throw new Error('Hay líneas duplicadas en la autenticación del pago.');
    }
    if (pi.status !== 'succeeded') {
      throw new Error(
        `La verificación 3D Secure de ${grupo.empresaNombre} no se completó (estado ${pi.status}).`
      );
    }
    if (pi.amount !== Math.round(grupo.importe * 100)) {
      throw new Error('El importe autenticado no coincide con el desglose de la propuesta.');
    }

    const charge =
      typeof pi.latest_charge === 'object' && pi.latest_charge !== null ? pi.latest_charge : null;
    const balance =
      charge && typeof charge.balance_transaction === 'object' && charge.balance_transaction !== null
        ? charge.balance_transaction
        : null;

    cobros.push({
      grupo,
      pi,
      cloneId: typeof pi.payment_method === 'string' ? pi.payment_method : pi.payment_method?.id ?? '',
      comisionStripe: balance ? redondear(balance.fee / 100) : null,
      chargeId: charge?.id ?? null,
    });
  }

  return cobros;
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const parsed = bodySchema.safeParse(body);

    if (!parsed.success) {
      return errorJson(parsed.error.issues.map((i) => i.message).join(' · '), 400);
    }

    const { propuestaId, paymentMethodId, setupIntentId, intentosCompletados } = parsed.data;

    // Antiabuso y anti-enumeración del portal público (deuda §6.6): un mismo
    // cliente no puede martillear el cobro ni probar propuestas ajenas.
    const ip = obtenerIp(req.headers);
    const limiteIp = limitar(`stripe:cobrar:ip:${ip}`, 10, 5 * 60_000);
    if (!limiteIp.permitido) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Demasiados intentos de pago. Espera unos minutos y vuelve a intentarlo.',
        },
        { status: 429, headers: { 'Retry-After': String(limiteIp.reintentarEnSegundos) } }
      );
    }

    const limitePropuesta = limitar(`stripe:cobrar:propuesta:${propuestaId}`, 5, 10 * 60_000);
    if (!limitePropuesta.permitido) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Se han hecho demasiados intentos de pago para esta propuesta. Contacta con tu agencia.',
        },
        { status: 429, headers: { 'Retry-After': String(limitePropuesta.reintentarEnSegundos) } }
      );
    }

    const admin = createAdminClient();

    // Modo de cobro vigente (0043): `stripe_cobro_directo = true` cobra en la
    // cuenta maestra de la plataforma (sin Connect ni application fee). Se lee
    // en cada cobro para que el cambio en /dashboard/admin surta efecto al
    // instante, sin desplegar.
    const { data: configCobro } = await admin
      .from('config_plataforma')
      .select('stripe_cobro_directo')
      .eq('id', 1)
      .maybeSingle();
    const cobroDirecto = configCobro?.stripe_cobro_directo === true;

    let stripe: Stripe;
    try {
      stripe = getStripe();
    } catch (error) {
      return errorJson(mensajeError(error), 503);
    }

    // La tarjeta debe venir de un SetupIntent de ESTA propuesta (evita usar
    // PaymentMethods ajenos y ata el cobro al portal correcto).
    const setupIntent = await stripe.setupIntents.retrieve(setupIntentId);
    const paymentMethodDelSetup =
      typeof setupIntent.payment_method === 'string'
        ? setupIntent.payment_method
        : setupIntent.payment_method?.id ?? null;

    if (setupIntent.status !== 'succeeded') {
      return errorJson('La tarjeta no se ha validado correctamente.', 409);
    }
    if (paymentMethodDelSetup !== paymentMethodId) {
      return errorJson('El método de pago no coincide con la validación.', 400);
    }
    if (setupIntent.metadata?.propuesta_id !== propuestaId) {
      return errorJson('El pago no corresponde a esta propuesta.', 400);
    }

    // ---- 1. La propuesta debe seguir vigente --------------------------------
    const { data: propuesta } = await admin
      .from('propuestas')
      .select('id, status, barco_id, fecha, clave_franja, moneda')
      .eq('id', propuestaId)
      .maybeSingle();

    if (!propuesta) {
      return errorJson('Propuesta no encontrada.', 404);
    }
    if (propuesta.status === 'rechazada' || propuesta.status === 'expirada') {
      return errorJson('Esta propuesta está cerrada y no admite pagos.', 409);
    }

    // 0053: multimoneda. Se guarda en mayúsculas (EUR/USD/GBP) y Stripe exige
    // el código ISO en minúsculas (eur/usd/gbp).
    const monedaPropuesta: 'EUR' | 'USD' | 'GBP' =
      propuesta.moneda === 'USD' || propuesta.moneda === 'GBP' ? propuesta.moneda : 'EUR';
    const monedaStripe = monedaPropuesta.toLowerCase();

    const { data: reservaExistente } = await admin
      .from('reservas')
      .select('id, status')
      .eq('proposal_id', propuestaId)
      .maybeSingle();

    const estadoReserva = reservaExistente?.status ?? null;

    // Idempotencia: si ya se pagó, no se vuelve a cobrar.
    if (estadoReserva && ESTADOS_CONFIRMADOS.includes(estadoReserva)) {
      return NextResponse.json({
        ok: true,
        reservaId: reservaExistente?.id,
        yaPagada: true,
        confirmada: true,
      });
    }
    if (estadoReserva === 'cancelada') {
      return errorJson('La reserva de esta propuesta está cancelada.', 409);
    }

    // Sin TBC vigente no se cobra nada (v3 §5.2 pasos 3–4).
    if (propuesta.barco_id) {
      const { data: disponibilidad } = await admin
        .from('disponibilidad')
        .select('estado, expires_at')
        .eq('barco_id', propuesta.barco_id)
        .eq('fecha', propuesta.fecha)
        .eq('clave_franja', propuesta.clave_franja)
        .maybeSingle();

      const expiraEl = disponibilidad?.expires_at ? new Date(disponibilidad.expires_at) : null;
      const tbcVigente =
        (disponibilidad?.estado === 'tbc' &&
          expiraEl !== null &&
          expiraEl.getTime() > Date.now()) ||
        (disponibilidad?.estado === 'reservado' && Boolean(reservaExistente));

      if (!tbcVigente) {
        return errorJson(
          'La retención de la franja ha caducado. No se ha realizado ningún cargo: pide una nueva propuesta a tu agencia.',
          409,
          { reservaId: null, confirmada: false }
        );
      }
    }

    // ---- 2. Líneas a cobrar, calculadas por la base de datos (v3 §6.3) ------
    const { data: desglose, error: desgloseError } = await admin.rpc('desglose_propuesta', {
      p_propuesta_id: propuestaId,
    });

    if (desgloseError) {
      return errorJson('No se pudo leer el desglose de la propuesta.', 500);
    }

    const lineas: LineaDesglose[] = (desglose ?? []).map((linea) => ({
      tipo: linea.tipo,
      empresa_cobradora_id: linea.empresa_cobradora_id,
      empresa_nombre: linea.empresa_nombre,
      concepto: linea.concepto,
      importe: Number(linea.importe),
    }));

    if (lineas.length === 0) {
      return errorJson('La propuesta no tiene líneas que cobrar.', 409);
    }

    const totalLineas = redondear(lineas.reduce((total, linea) => total + linea.importe, 0));
    const lineasTasa = lineas.filter((linea) => linea.tipo === 'tasa_plataforma');
    const tasaTotal = redondear(lineasTasa.reduce((total, linea) => total + linea.importe, 0));
    const lineasCobrables = lineas.filter((linea) => linea.tipo !== 'tasa_plataforma');

    if (lineasCobrables.length === 0) {
      return errorJson('No hay líneas cobrables en la propuesta.', 422);
    }
    if (lineasCobrables.some((linea) => !linea.empresa_cobradora_id)) {
      return errorJson('Hay líneas sin empresa cobradora.', 422);
    }

    // ---- 3. Cobro: Connect por empresa o cuenta maestra (modo directo) ------
    const empresaIds = Array.from(
      new Set(
        lineasCobrables
          .map((linea) => linea.empresa_cobradora_id)
          .filter((id): id is string => Boolean(id))
      )
    );

    const grupos: Grupo[] = [];

    if (cobroDirecto) {
      // Modo «cobro directo» (0043): un único PaymentIntent en la cuenta
      // maestra de la plataforma, con todo el desglose dentro. No se usa
      // Stripe Connect: ni `stripeAccount`, ni `transfer_data`, ni
      // `application_fee_amount`. La empresa cobradora de las líneas se
      // conserva en `metadata.empresa_cobradora_id` (la del barco si existe).
      const primaria =
        lineasCobrables.find((linea) => linea.tipo === 'barco') ?? lineasCobrables[0];

      grupos.push({
        cuenta: CUENTA_PLATAFORMA,
        empresaId: primaria.empresa_cobradora_id ?? empresaIds[0],
        empresaNombre: primaria.empresa_nombre,
        tipos: lineasCobrables.map((linea) => linea.tipo),
        importe: redondear(lineasCobrables.reduce((total, linea) => total + linea.importe, 0)),
        esPrimario: true,
      });
    } else {
      const { data: empresas } = await admin
        .from('empresas')
        .select('id, nombre, stripe_account_id')
        .in('id', empresaIds);

      for (const empresaId of empresaIds) {
        const empresa = empresas?.find((candidata) => candidata.id === empresaId);

        if (!empresa) {
          return errorJson('Falta una empresa cobradora en el sistema.', 422);
        }
        if (!empresa.stripe_account_id) {
          return errorJson(
            `La empresa ${empresa.nombre} aún no tiene Stripe Connect configurado.`,
            409
          );
        }

        const account = await stripe.accounts.retrieve(empresa.stripe_account_id);
        if (!account.charges_enabled) {
          return errorJson(
            `La cuenta de Stripe de ${empresa.nombre} no admite cobros todavía.`,
            409
          );
        }

        const lineasGrupo = lineasCobrables.filter(
          (linea) => linea.empresa_cobradora_id === empresaId
        );

        grupos.push({
          cuenta: empresa.stripe_account_id,
          empresaId,
          empresaNombre: empresa.nombre,
          tipos: lineasGrupo.map((linea) => linea.tipo),
          importe: redondear(lineasGrupo.reduce((total, linea) => total + linea.importe, 0)),
          esPrimario: lineasGrupo.some((linea) => linea.tipo === 'barco'),
        });
      }
    }

    if (grupos.length === 0) {
      return errorJson('No se pudo determinar ninguna cuenta cobradora.', 422);
    }

    // El application fee (tasa) se retiene en el cargo del barco o, si no hay,
    // en el de la agencia (producto propio sin barco) — v3 §6.2.
    if (!grupos.some((grupo) => grupo.esPrimario)) {
      grupos[0].esPrimario = true;
    }

    // Invariante: lo que se va a cobrar debe ser exactamente el pago inicial.
    const totalCobrable = redondear(grupos.reduce((total, grupo) => total + grupo.importe, 0));
    if (Math.abs(totalCobrable + tasaTotal - totalLineas) > 0.01) {
      return errorJson('El desglose de la propuesta no cuadra; no se ha cobrado nada.', 422);
    }

    // ---- 3 bis. Auditoría legal previa al cargo (Fase 15) ------------------
    // Se registra ANTES de cobrar (también en la vuelta 3DS, idempotente si ya
    // existe). No toca 3DS: solo persiste fecha + versión de términos.
    {
      const { data: textosLegales } = await admin
        .from('config_plataforma')
        .select('texto_aviso_legal, texto_privacidad, texto_cookies, texto_condiciones_plataforma')
        .eq('id', 1)
        .maybeSingle();
      const { error: errorTerminos } = await admin
        .from('propuestas')
        .update({
          terminos_aceptados_at: new Date().toISOString(),
          version_terminos: versionTerminos(textosLegales),
        })
        .eq('id', propuestaId)
        .is('terminos_aceptados_at', null);
      if (errorTerminos) console.error('Aceptación de términos:', errorTerminos.message);
    }

    // ---- 4. Direct charges en Stripe Connect -------------------------------
    // Todavía no hay reserva: primero se cobra y solo después se confirma.
    const cobros: Cobro[] = [];
    const intentoId = randomUUID();
    const acciones: AccionAutenticacion[] = [];

    try {
      if (intentosCompletados && intentosCompletados.length > 0) {
        // Segunda vuelta: el banco ya autenticó la tarjeta en el navegador.
        const autenticados = await recuperarCobrosAutenticados(
          stripe,
          intentosCompletados,
          grupos,
          propuestaId
        );

        if (autenticados.length !== grupos.length) {
          throw new Error(
            'Faltan cargos autenticados para confirmar la reserva. Vuelve a intentarlo.'
          );
        }

        cobros.push(...autenticados);
      } else {
        for (const grupo of grupos) {
          // En Connect la tarjeta se clona en la cuenta de la empresa cobradora;
          // en modo cobro directo ya vive en la cuenta maestra (SetupIntent).
          const cloneId = cobroDirecto
            ? paymentMethodId
            : (
                await stripe.paymentMethods.create(
                  { payment_method: paymentMethodId },
                  { stripeAccount: grupo.cuenta }
                )
              ).id;

          const fee =
            !cobroDirecto && grupo.esPrimario && tasaTotal > 0
              ? Math.round(tasaTotal * 100)
              : undefined;

          const pi = await stripe.paymentIntents.create(
            {
              amount: Math.round(grupo.importe * 100),
              currency: monedaStripe,
              payment_method: cloneId,
              confirm: true,
              // Métodos automáticos (tarjeta incluida) con confirmación en el
              // cliente: así el banco puede pedir 3D Secure (`requires_action`)
              // y el navegador completar `handleNextAction`.
              automatic_payment_methods: { enabled: true },
              // Modo cobro directo (0043): sin application_fee_amount ni
              // transfer_data; el importe íntegro entra en la cuenta maestra.
              application_fee_amount: fee,
              metadata: {
                propuesta_id: propuestaId,
                empresa_cobradora_id: grupo.empresaId,
                ...(cobroDirecto ? { modo_cobro: 'directo' } : {}),
              },
              expand: ['latest_charge.balance_transaction'],
            },
            cobroDirecto
              ? { idempotencyKey: `cobro-${intentoId}-${grupo.empresaId}` }
              : { stripeAccount: grupo.cuenta, idempotencyKey: `cobro-${intentoId}-${grupo.empresaId}` }
          );

          // El banco exige autenticación: esta línea aún no está cobrada. Se
          // devuelve su `client_secret` para completar 3DS en el navegador.
          if (pi.status === 'requires_action') {
            if (!pi.client_secret) {
              throw new Error(
                `Stripe no devolvió el client_secret de ${grupo.empresaNombre} para el 3D Secure.`
              );
            }

            acciones.push({
              paymentIntentId: pi.id,
              clientSecret: pi.client_secret,
              stripeAccount: grupo.cuenta,
              empresa: grupo.empresaNombre,
              importe: grupo.importe,
            });
            continue;
          }

          if (pi.status !== 'succeeded') {
            throw new Error(`El cargo de ${grupo.empresaNombre} quedó en estado ${pi.status}.`);
          }

          const charge =
            typeof pi.latest_charge === 'object' && pi.latest_charge !== null
              ? pi.latest_charge
              : null;
          const balance =
            charge &&
            typeof charge.balance_transaction === 'object' &&
            charge.balance_transaction !== null
              ? charge.balance_transaction
              : null;

          cobros.push({
            grupo,
            pi,
            cloneId,
            comisionStripe: balance ? redondear(balance.fee / 100) : null,
            chargeId: charge?.id ?? null,
          });
        }
      }
    } catch (error) {
      // Reembolsar lo ya cobrado: sin todos los cargos no hay reserva (v3 §6.2).
      await reembolsarCobros(stripe, cobros);

      const fallido = grupos[cobros.length] ?? null;
      const intentos: IntentoAuditoria[] = cobros.map((cobro) => ({
        empresaId: cobro.grupo.empresaId,
        cuenta: cobro.grupo.cuenta,
        piId: cobro.pi.id,
        importe: cobro.grupo.importe,
        estado: 'reembolsado',
        motivo: 'Cargo revertido: el resto de líneas no se pudo cobrar.',
      }));

      if (fallido) {
        intentos.push({
          empresaId: fallido.empresaId,
          cuenta: fallido.cuenta,
          piId: null,
          importe: fallido.importe,
          estado: 'fallido',
          motivo: mensajeError(error),
        });
      }

      await registrarIntentos(admin, propuestaId, intentos);

      return errorJson(mensajeError(error), 502, { reservaId: null, confirmada: false });
    }

    // ---- 4 bis. 3D Secure del banco ----------------------------------------
    // Si alguna línea quedó en `requires_action`, todavía no se ha cobrado: se
    // devuelven los `client_secret` para que `PagoUnico.tsx` ejecute
    // `stripe.handleNextAction({ clientSecret })` y vuelva a llamar al endpoint
    // con `intentosCompletados` para confirmar la propuesta.
    if (acciones.length > 0) {
      await registrarIntentos(
        admin,
        propuestaId,
        acciones.map((accion) => ({
          empresaId: grupos.find((grupo) => grupo.cuenta === accion.stripeAccount)?.empresaId ?? null,
          cuenta: accion.stripeAccount,
          piId: accion.paymentIntentId,
          importe: accion.importe,
          estado: 'pendiente' as const,
          motivo: 'Pendiente de autenticación 3D Secure del banco.',
        }))
      );

      return NextResponse.json(
        {
          ok: false,
          requiresAction: true,
          error:
            'Tu banco pide una verificación adicional (3D Secure). Complétala para terminar el pago.',
          acciones,
          cobrosCompletados: cobros.map((cobro) => ({
            paymentIntentId: cobro.pi.id,
            stripeAccount: cobro.grupo.cuenta,
          })),
          reservaId: null,
          confirmada: false,
        },
        { status: 409 }
      );
    }

    // ---- 5. Confirmación atómica SOLO con todos los cargos cobrados ---------
    const pagos = construirPagos(cobros, lineasCobrables, lineasTasa, tasaTotal, cobroDirecto);

    const { data: confirmacion, error: confirmacionError } = await admin.rpc(
      'confirmar_pago_propuesta',
      { p_propuesta_id: propuestaId, p_pagos: pagos }
    );

    const fila = confirmacion?.[0];

    if (confirmacionError || !fila) {
      // Stripe ya cobró pero no se pudo crear la reserva: se devuelve el dinero
      // para no dejar al cliente pagando una propuesta sin reserva.
      await reembolsarCobros(stripe, cobros);
      await registrarIntentos(
        admin,
        propuestaId,
        cobros.map((cobro) => ({
          empresaId: cobro.grupo.empresaId,
          cuenta: cobro.grupo.cuenta,
          piId: cobro.pi.id,
          importe: cobro.grupo.importe,
          estado: 'reembolsado' as const,
          motivo: confirmacionError?.message ?? 'No se pudo confirmar la reserva tras el cobro.',
        }))
      );

      // Fase 8: el detalle SQL se queda en el servidor (logs + `pagos.motivo`);
      // al navegador del cliente solo le llega un mensaje neutro y accionable.
      console.error('Cobro · confirmar_pago_propuesta:', confirmacionError?.message);
      return errorJson(
        'El cobro se ha revertido y no se ha creado la reserva. Contacta con tu agencia si el importe no aparece liberado en unos minutos.',
        500,
        { reservaId: null, confirmada: false }
      );
    }

    // 0053: la reserva hereda la moneda de la propuesta (la RPC de confirmación
    // no la copia y `reservas.moneda` cae a 'EUR' por defecto).
    await admin
      .from('reservas')
      .update({ moneda: monedaPropuesta })
      .eq('id', fila.reserva_id);

    // Email de confirmación con QR de embarque (idempotente por reserva).
    const final = await finalizarReservaSiPagada(fila.reserva_id);

    return NextResponse.json({
      ok: true,
      reservaId: fila.reserva_id,
      total: Number(fila.total),
      pagoInicial: Number(fila.pago_inicial),
      saldoBarco: Number(fila.saldo_barco),
      estado: fila.estado,
      yaPagada: fila.ya_confirmada,
      confirmada: final.confirmada,
      comision: final.comision,
    });
  } catch (error) {
    // Fase 8: nunca se devuelve el mensaje crudo de Stripe/Postgres al cliente.
    console.error('Cobro · error inesperado:', mensajeError(error));
    return NextResponse.json(
      { ok: false, error: 'No se pudo completar el pago. No se ha confirmado ninguna reserva.' },
      { status: 500 }
    );
  }
}
