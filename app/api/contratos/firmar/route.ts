import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/utils/supabase-admin';
import { limitar, obtenerIp } from '@/utils/rate-limit';
import { uuidSchema } from '@/utils/validacion';
import {
  resolverCapitanContrato,
  resolverContratoBarco,
} from '@/utils/contrato-capitan';

/**
 * Firma electrónica del contrato a nombre del capitán (THE TRIBE Bloque D,
 * `0038`). El portal público escribe vía service role: valida que la reserva
 * existe y está pagada (`confirmada`/`pagada`/…), resuelve capitán y plantilla
 * del armador **en servidor** (nunca los acepta del navegador) y guarda el
 * snapshot en `reserva_contratos`. Solo entonces el portal y los emails
 * muestran el QR real (`reservas.checkin_token`).
 */

export const runtime = 'nodejs';

/** Estados en los que el pago ya está confirmado: se puede firmar. */
const ESTADOS_PAGADOS = ['confirmada', 'en_curso', 'completada', 'pagada'];

const acompananteSchema = z.object({
  nombre: z.string().trim().min(2, 'Escribe el nombre del acompañante').max(120),
  documento: z.string().trim().min(3, 'Escribe el documento del acompañante').max(60),
});

const bodySchema = z.object({
  /** Propuesta del portal (`/client/[id]`): ata la firma a la reserva pagada. */
  propuestaId: uuidSchema,
  titularNombre: z.string().trim().min(2, 'Escribe tu nombre completo').max(120),
  titularDocumento: z.string().trim().min(3, 'Escribe tu DNI o pasaporte').max(60),
  acompanantes: z.array(acompananteSchema).max(30).optional().default([]),
  /** Firma en canvas como data URL PNG (límite del CHECK de `0038`). */
  firmaDatos: z
    .string()
    .startsWith('data:image/png;base64,', 'Falta tu firma en el recuadro')
    .min(100, 'Falta tu firma en el recuadro')
    .max(300000, 'La firma es demasiado grande; inténtalo en un recuadro más pequeño'),
});

const errorJson = (error: string, status: number, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ ok: false, error, ...extra }, { status });

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const parsed = bodySchema.safeParse(body);

    if (!parsed.success) {
      return errorJson(parsed.error.issues.map((i) => i.message).join(' · '), 400);
    }

    const { propuestaId, titularNombre, titularDocumento, acompanantes, firmaDatos } = parsed.data;

    // Antiabuso del portal público: firmar es un acto jurídico, no un martilleo.
    const ip = obtenerIp(req.headers);
    const limiteIp = limitar(`contratos:firmar:ip:${ip}`, 10, 5 * 60_000);
    if (!limiteIp.permitido) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Demasiados intentos. Espera unos minutos y vuelve a intentarlo.',
        },
        { status: 429, headers: { 'Retry-After': String(limiteIp.reintentarEnSegundos) } }
      );
    }

    const limitePropuesta = limitar(`contratos:firmar:propuesta:${propuestaId}`, 5, 10 * 60_000);
    if (!limitePropuesta.permitido) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Se han hecho demasiados intentos de firma para esta reserva. Contacta con tu agencia.',
        },
        { status: 429, headers: { 'Retry-After': String(limitePropuesta.reintentarEnSegundos) } }
      );
    }

    const admin = createAdminClient();

    // 1) La firma va atada a la propuesta del portal: debe existir su reserva.
    const { data: propuesta } = await admin
      .from('propuestas')
      .select('id, agencia_id, barco_id')
      .eq('id', propuestaId)
      .maybeSingle();

    if (!propuesta) return errorJson('Propuesta no encontrada.', 404);

    const { data: reserva } = await admin
      .from('reservas')
      .select('id, status, proposal_id, barco_id, assigned_captain_id')
      .eq('proposal_id', propuestaId)
      .maybeSingle();

    if (!reserva) {
      return errorJson('Todavía no hay una reserva pagada para esta propuesta.', 409);
    }
    if (!ESTADOS_PAGADOS.includes(reserva.status ?? '')) {
      return errorJson('El contrato solo puede firmarse tras confirmar el pago.', 409);
    }

    // Idempotencia: una firma por reserva (UNIQUE). Si ya existe, se desbloquea.
    const { data: existente } = await admin
      .from('reserva_contratos')
      .select('id')
      .eq('reserva_id', reserva.id)
      .maybeSingle();

    if (existente) {
      return NextResponse.json({ ok: true, yaFirmado: true });
    }

    // 2) Capitán y plantilla se resuelven en servidor (nunca del navegador).
    const capitan = await resolverCapitanContrato(
      admin,
      { assigned_captain_id: reserva.assigned_captain_id },
      reserva.id
    );
    const { texto: plantilla, armadorId } = await resolverContratoBarco(
      admin,
      propuesta.barco_id ?? reserva.barco_id
    );

    if (!plantilla) {
      return errorJson(
        'El armador aún no ha publicado el texto del contrato. Contacta con tu agencia.',
        409
      );
    }

    // 3) Snapshot firmado: titular, acompañantes, texto vigente y firma PNG.
    const { error: insercionError } = await admin.from('reserva_contratos').insert({
      reserva_id: reserva.id,
      capitan_id: capitan.id,
      capitan_nombre: capitan.nombre,
      titular_nombre: titularNombre,
      titular_documento: titularDocumento,
      acompanantes,
      texto_contrato: plantilla,
      firma_datos: firmaDatos,
    });

    if (insercionError) {
      // Detalle solo en servidor (nunca el error crudo de Postgres al cliente).
      console.error('Contrato firmar · insert:', insercionError.message);
      return errorJson('No se pudo guardar la firma. Inténtalo de nuevo.', 500);
    }

    // 4) Historial unificado (auxiliar: nunca tumba la firma ya guardada).
    // La CHECK de `movimientos_historial.categoria` solo admite
    // reserva|pago|comision|cancelacion|incidencia → se usa `reserva`.
    try {
      await admin.from('movimientos_historial').insert({
        reserva_id: reserva.id,
        propuesta_id: propuestaId,
        agencia_id: propuesta.agencia_id,
        armador_id: armadorId,
        capitan_id: capitan.id,
        categoria: 'reserva',
        titulo: 'Contrato firmado por el cliente',
        detalle: `${titularNombre} firmó el contrato a nombre de ${capitan.nombre}.`,
        importe: null,
        actor_nombre: titularNombre,
      });
    } catch (errorHistorial) {
      console.error(
        'Contrato firmar · historial:',
        errorHistorial instanceof Error ? errorHistorial.message : 'error desconocido'
      );
    }

    return NextResponse.json({ ok: true, yaFirmado: false });
  } catch (error) {
    console.error(
      'Contrato firmar · error inesperado:',
      error instanceof Error ? error.message : 'error desconocido'
    );
    return NextResponse.json(
      { ok: false, error: 'No se pudo guardar la firma. Inténtalo de nuevo.' },
      { status: 500 }
    );
  }
}

