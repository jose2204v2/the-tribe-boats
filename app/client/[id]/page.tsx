import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { createAdminClient } from '@/utils/supabase-admin';
import {
  digitosWhatsappAgencia,
  enlaceWhatsapp,
  type ContactoWhatsappAgencia,
} from '@/utils/whatsapp-comercial';
import { ERROR_CONSULTA_PUBLICA, leerUuidDeRuta } from '@/utils/validacion';
import { resolverDisenoPropuesta } from '@/utils/captacion-visual';
import {
  resolverArmadorReserva,
  resolverCapitanContrato,
  resolverPlantillaContrato,
} from '@/utils/contrato-capitan';
import PortalCliente from './PortalCliente';
import { formatearFecha } from './formato';
import type {
  PortalAcompanante,
  PortalAsesor,
  PortalContrato,
  PortalExperiencia,
  PortalDiseno,
  PortalGaleria,
  PortalIncluido,
  PortalLinea,
  PortalPropuesta,
  PortalReserva,
  PortalTbc,
} from './types';

export const dynamic = 'force-dynamic';

function PortalNoConfigurado() {
  return (
    <div className="flex min-h-screen items-center justify-center px-6 text-center text-lux-ink">
      <div className="card-luxury max-w-md p-8">
        <h1 className="font-display text-xl font-semibold text-lux-ink mb-2">Portal no disponible</h1>
        <p className="text-sm text-slate-600">
          Falta configurar <code className="text-lux-ink">SUPABASE_SERVICE_ROLE_KEY</code> en el
          servidor. Contacta con tu agencia.
        </p>
      </div>
    </div>
  );
}

/**
 * Aviso neutro para el visitante (Fase 8).
 *
 * El detalle real del error se queda en los logs del servidor: nunca se pinta el
 * mensaje crudo de Postgres/Supabase en una página pública.
 */
function PortalAviso({ titulo }: { titulo: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center px-6 text-center text-lux-ink">
      <div className="card-luxury max-w-md p-8">
        <h1 className="font-display text-xl font-semibold text-lux-ink mb-2">{titulo}</h1>
        <p className="text-sm text-slate-600">{ERROR_CONSULTA_PUBLICA}</p>
      </div>
    </div>
  );
}

/**
 * Portal público del cliente (v3 §5.2 pasos 2–4 y §6.2).
 *
 * Server Component: lee con service role y solo expone los datos permitidos
 * (propuesta, barco sin capitán, desglose, TBC, ficha PDF y WhatsApp del agente).
 * No hay políticas `anon` (v3 §3.3). El chat interno se retiró en el Bloque 1 de
 * la Fase 7: el contacto con el cliente es WhatsApp Directo.
 */
export default async function ClientPortalPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // Fase 8: el identificador llega por URL y se valida con Zod antes de consultar.
  const propuestaId = leerUuidDeRuta(id);
  if (!propuestaId) notFound();

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return <PortalNoConfigurado />;
  }

  const { data: propuesta, error: propuestaError } = await admin
    .from('propuestas')
    .select(
      'id, fecha, clave_franja, status, base_price, total_price, moneda, barco_id, agencia_id, clientes (nombre, apellidos), barcos (nombre, capacidad, imagenes, experiencias, ficha_pdf_url, modalidad_tarifa), empresas (nombre, whatsapp_comercial, cliente_contacto_telefono, brand_color, captacion_visual)'
    )
    .eq('id', propuestaId)
    .maybeSingle();

  if (propuestaError) {
    // El detalle solo va al servidor: al cliente nunca se le expone el error SQL.
    console.error('Portal del cliente · propuesta:', propuestaError.message);
    return <PortalAviso titulo="Portal no disponible" />;
  }
  if (!propuesta) notFound();

  if (propuesta.status === 'rechazada' || propuesta.status === 'expirada') {
    return (
      <div className="flex min-h-screen items-center justify-center px-6 text-center text-lux-ink">
        <div className="card-luxury max-w-md p-8">
          <h1 className="font-display text-xl font-semibold text-lux-ink mb-2">
            Propuesta no disponible
          </h1>
          <p className="text-sm text-slate-600">
            Esta propuesta está {propuesta.status === 'expirada' ? 'caducada' : 'cerrada'}. Pide una
            nueva propuesta a tu agencia.
          </p>
        </div>
      </div>
    );
  }

  const barco = propuesta.barcos as {
    nombre?: string;
    capacidad?: number;
    imagenes?: string[] | null;
    experiencias?: unknown;
    ficha_pdf_url?: string | null;
    modalidad_tarifa?: string | null;
  } | null;
  const agencia = propuesta.empresas as {
    nombre?: string;
    whatsapp_comercial?: string | null;
    cliente_contacto_telefono?: string | null;
    brand_color?: string | null;
    captacion_visual?: unknown;
  } | null;
  const cliente = propuesta.clientes as { nombre?: string; apellidos?: string } | null;

  // Fase 5: galería del barco, experiencias a bordo y asesor que firma la
  // propuesta. Todo son datos públicos del charter: nunca tarifas del armador ni
  // comisiones (v3 §3.3).
  const fotosArmador = soloUrls(barco?.imagenes);
  const mediaAgencia = await cargarMediaAgencia(admin, propuesta.agencia_id, propuesta.barco_id);
  const fotosAgencia = soloUrls(mediaAgencia?.imagenes);
  // Galería propia del agente VIP (0046): si la agencia VIP guardó una
  // selección ordenada para este barco, manda ella. Vacía ⇒ lógica de siempre
  // (presentación de la agencia + fotos base del armador).
  const seleccionVip = await cargarSeleccionVipPortal(admin, propuesta.agencia_id, propuesta.barco_id);

  // Bloque 1: si la agencia subió fotos propias se muestran primero y, solo si
  // `incluir_fotos_armador`, se suman las del armador. Sin fotos propias se usa
  // la galería del armador.
  const galeria: PortalGaleria =
    seleccionVip.length > 0
      ? seleccionVip
      : fotosAgencia.length > 0
        ? mediaAgencia?.incluir_fotos_armador === false
          ? fotosAgencia
          : [...fotosAgencia, ...fotosArmador]
        : fotosArmador;

  const experiencias: PortalExperiencia[] = leerExperienciasPortal(barco?.experiencias);
  const asesor: PortalAsesor = await cargarAsesorPropuesta(admin, propuesta.agencia_id);

  // Ampliación Fase 9: el personalizador visual de la agencia creadora también
  // viste esta página (paleta, estilo de tarjeta, imagen de cabecera y mensaje
  // editorial). Con el toggle apagado se devuelve el diseño de plataforma.
  const diseno: PortalDiseno = resolverDisenoPropuesta(
    agencia?.captacion_visual,
    agencia?.brand_color
  );

  // Ficha técnica PDF: solo se ofrece si el armador la subió y la agencia no la
  // ha ocultado en su presentación.
  const fichaPdfUrl =
    barco?.ficha_pdf_url && mediaAgencia?.mostrar_ficha_pdf !== false
      ? barco.ficha_pdf_url
      : null;

  // WhatsApp Directo del agente: sustituye al chat interno del portal (Bloque 1).
  const whatsappUrl = construirWhatsappPortal({
    empresa: agencia,
    cliente,
    barcoNombre: barco?.nombre ?? 'tu embarcación',
    fecha: propuesta.fecha,
    claveFranja: propuesta.clave_franja,
    propuestaId: propuesta.id,
  });

  const { data: desglose } = await admin.rpc('desglose_propuesta', {
    p_propuesta_id: propuestaId,
  });

  // THE TRIBE 0036: incluidos de serie del barco (gratuitos, 0 €). Son datos
  // públicos del charter: se listan siempre, haya o no Stripe de agencia.
  const incluidos: PortalIncluido[] = await cargarIncluidosBarco(admin, propuesta.barco_id);

  const lineas: PortalLinea[] = (desglose ?? []).map((linea) => ({
    tipo: linea.tipo,
    concepto: linea.concepto,
    destinatario: linea.empresa_nombre,
    importe: Number(linea.importe),
    pctDeposito: linea.pct_deposito === null ? null : Number(linea.pct_deposito),
  }));

  const pagoInicial = lineas.reduce((total, linea) => total + linea.importe, 0);
  const depositoBarco = lineas
    .filter((linea) => linea.tipo === 'barco')
    .reduce((total, linea) => total + linea.importe, 0);
  const precioBarco = Number(propuesta.base_price) || Number(propuesta.total_price) || 0;
  const saldoBarco = Math.max(Math.round((precioBarco - depositoBarco) * 100) / 100, 0);

  const { data: reserva } = await admin
    .from('reservas')
    .select('id, status, total_price, checkin_token, assigned_captain_id, barco_id')
    .eq('proposal_id', propuestaId)
    .maybeSingle();

  let tbc: PortalTbc = null;
  if (propuesta.barco_id) {
    const { data: disponibilidad } = await admin
      .from('disponibilidad')
      .select('estado, expires_at')
      .eq('barco_id', propuesta.barco_id)
      .eq('fecha', propuesta.fecha)
      .eq('clave_franja', propuesta.clave_franja)
      .maybeSingle();

    if (disponibilidad) {
      tbc = {
        estado: disponibilidad.estado ?? 'disponible',
        expiraEl: disponibilidad.expires_at,
      };
    }
  }

  const propuestaPortal: PortalPropuesta = {
    id: propuesta.id,
    barcoNombre: barco?.nombre ?? 'Embarcación',
    barcoCapacidad: barco?.capacidad ?? null,
    modalidadTarifa:
      barco?.modalidad_tarifa === 'todo_incluido' || barco?.modalidad_tarifa === 'solo_barco'
        ? barco.modalidad_tarifa
        : 'pendiente_confirmar',
    agenciaNombre: agencia?.nombre ?? 'THE TRIBE',
    fecha: propuesta.fecha,
    claveFranja: propuesta.clave_franja,
    estado: propuesta.status ?? 'borrador',
    // 0053: moneda de la propuesta (EUR por defecto si la columna viene vacía).
    moneda: propuesta.moneda === 'USD' || propuesta.moneda === 'GBP' ? propuesta.moneda : 'EUR',
  };

  const reservaPortal: PortalReserva = reserva
    ? {
        id: reserva.id,
        estado: reserva.status ?? 'pendiente_pago',
        total: Number(reserva.total_price),
      }
    : null;

  const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? null;

  // Contrato a nombre del capitán (Bloque D, `0038`): gate del QR.
  // Sin firma NO se construye `checkinUrl`, así el token nunca llega al navegador.
  const contratoPortal: PortalContrato = await cargarContratoPortal(
    admin,
    reserva
      ? {
          reservaId: reserva.id,
          assignedCaptainId: reserva.assigned_captain_id,
          barcoId: propuesta.barco_id ?? reserva.barco_id ?? null,
        }
      : null
  );

  // QR de embarque (v3 §5.2 paso 5 y §11): solo tras firmar el contrato.
  const cabeceras = await headers();
  const host = cabeceras.get('host') ?? 'localhost:3000';
  const protocolo = host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https';
  const checkinUrl =
    contratoPortal.firmado && reserva?.checkin_token
      ? `${protocolo}://${host}/checkin/${reserva.checkin_token}`
      : null;

  return (
    <PortalCliente
      propuesta={propuestaPortal}
      lineas={lineas}
      pagoInicial={pagoInicial}
      saldoBarco={saldoBarco}
      tbc={tbc}
      reserva={reservaPortal}
      publishableKey={publishableKey}
      checkinUrl={checkinUrl}
      contrato={contratoPortal}
      galeria={galeria}
      experiencias={experiencias}
      asesor={asesor}
      fichaPdfUrl={fichaPdfUrl}
      whatsappUrl={whatsappUrl}
      incluidos={incluidos}
      diseno={diseno}
    />
  );
}

/**
 * Asesor que firma la propuesta (Fase 5).
 *
 * `propuestas` no guarda el usuario creador, así que se usa el primer
 * coordinador o comercial **activo** de la agencia de la propuesta y, si no hay,
 * cualquier miembro activo. Solo se devuelven nombre y foto: nunca datos
 * internos.
 */
async function cargarAsesorPropuesta(
  admin: ReturnType<typeof createAdminClient>,
  agenciaId: string | null
): Promise<PortalAsesor> {
  if (!agenciaId) return null;

  const { data: miembros } = await admin
    .from('membresias')
    .select('usuario_id, puesto')
    .eq('empresa_id', agenciaId)
    .eq('activo', true)
    .order('created_at', { ascending: true });

  const lista = miembros ?? [];
  if (lista.length === 0) return null;

  const puesto = (valor: string | null) => (valor ?? '').toLowerCase();
  const elegido =
    lista.find(
      (miembro) =>
        puesto(miembro.puesto).includes('coordinador') ||
        puesto(miembro.puesto).includes('comercial') ||
        puesto(miembro.puesto).includes('agencia')
    ) ?? lista[0];

  const { data: perfil } = await admin
    .from('usuarios')
    .select('first_name, last_name, email, avatar_url')
    .eq('id', elegido.usuario_id)
    .maybeSingle();

  const nombre = [perfil?.first_name, perfil?.last_name]
    .filter((parte): parte is string => Boolean(parte && parte.trim()))
    .join(' ')
    .trim();

  if (!nombre && !perfil?.avatar_url) return null;

  return {
    nombre: nombre || perfil?.email || 'tu asesor',
    avatarUrl: perfil?.avatar_url ?? null,
  };
}

/**
 * Incluidos de serie del barco (`barco_incluidos` → `extras` gratuitos).
 * Solo nombre: nunca importe ni proveedor (datos públicos del charter).
 */
async function cargarIncluidosBarco(
  admin: ReturnType<typeof createAdminClient>,
  barcoId: string | null
): Promise<PortalIncluido[]> {
  if (!barcoId) return [];

  const { data } = await admin
    .from('barco_incluidos')
    .select('extras (name)')
    .eq('barco_id', barcoId)
    .order('created_at', { ascending: true });

  if (!data) return [];

  return data.flatMap((fila) => {
    const extra = fila.extras as { name?: string } | null;
    const nombre = extra?.name?.trim();
    return nombre ? [{ nombre }] : [];
  });
}

/**
 * Contrato del portal (Bloque D, `0038`).
 *
 * Si ya está firmado devuelve el snapshot (titular, acompañantes y firma) para
 * desbloquear el QR. Si no, resuelve capitán y plantilla del armador en
 * servidor para pintar el formulario: el navegador nunca elige ninguno de los
 * dos y el endpoint los vuelve a resolver al guardar.
 */
async function cargarContratoPortal(
  admin: ReturnType<typeof createAdminClient>,
  reserva: { reservaId: string; assignedCaptainId: string | null; barcoId: string | null } | null
): Promise<PortalContrato> {
  const pendiente: PortalContrato = {
    firmado: false,
    capitanNombre: null,
    plantillaTexto: null,
    titularNombre: null,
    titularDocumento: null,
    acompanantes: [],
    firmadoEl: null,
    firmaDatos: null,
  };

  if (!reserva) return pendiente;

  const { data: contrato } = await admin
    .from('reserva_contratos')
    .select('capitan_nombre, titular_nombre, titular_documento, acompanantes, firmado_en, firma_datos')
    .eq('reserva_id', reserva.reservaId)
    .maybeSingle();

  if (contrato) {
    return {
      firmado: true,
      capitanNombre: contrato.capitan_nombre,
      plantillaTexto: null,
      titularNombre: contrato.titular_nombre,
      titularDocumento: contrato.titular_documento,
      acompanantes: leerAcompanantesPortal(contrato.acompanantes),
      firmadoEl: contrato.firmado_en,
      // 0053: los contratos firmados externamente (alta manual) guardan un
      // marcador en `firma_datos` en vez de un PNG: no se pinta como imagen.
      firmaDatos: contrato.firma_datos.startsWith('data:image/png;base64,')
        ? contrato.firma_datos
        : null,
    };
  }

  const capitan = await resolverCapitanContrato(
    admin,
    { assigned_captain_id: reserva.assignedCaptainId },
    reserva.reservaId
  );
  const armadorId = await resolverArmadorReserva(admin, reserva.barcoId);
  const plantillaTexto = await resolverPlantillaContrato(admin, armadorId);

  return { ...pendiente, capitanNombre: capitan.nombre, plantillaTexto };
}

/** Normaliza el jsonb `reserva_contratos.acompanantes` a la lista del portal. */
function leerAcompanantesPortal(valor: unknown): PortalAcompanante[] {
  if (!Array.isArray(valor)) return [];

  return valor.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const registro = item as Record<string, unknown>;
    const nombre = typeof registro.nombre === 'string' ? registro.nombre.trim() : '';
    const documento = typeof registro.documento === 'string' ? registro.documento.trim() : '';
    if (!nombre && !documento) return [];
    return [{ nombre, documento }];
  });
}

/** Normaliza el jsonb `barcos.experiencias` a las tarjetas del portal. */
function leerExperienciasPortal(valor: unknown): PortalExperiencia[] {
  if (!Array.isArray(valor)) return [];

  return valor.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const registro = item as Record<string, unknown>;
    const titulo = typeof registro.titulo === 'string' ? registro.titulo : '';
    if (!titulo.trim()) return [];

    return [
      {
        titulo,
        descripcion: typeof registro.descripcion === 'string' ? registro.descripcion : '',
        imagenUrl: typeof registro.imagen_url === 'string' ? registro.imagen_url : null,
      },
    ];
  });
}

/** URLs de imagen válidas (ignora nulos, vacíos y tipos inesperados). */
function soloUrls(valor: unknown): string[] {
  if (!Array.isArray(valor)) return [];
  return valor.filter((url): url is string => typeof url === 'string' && url.trim().length > 0);
}

type MediaAgenciaPortal = {
  imagenes: string[];
  incluir_fotos_armador: boolean;
  mostrar_ficha_pdf: boolean;
};

/**
 * Presentación propia de la agencia para este barco (`barco_media_agencia`,
 * Bloque 1). Se lee con service role: la fila solo pertenece a la agencia, pero
 * el portal es público y necesita saber qué fotos y si mostrar la ficha PDF.
 */
async function cargarMediaAgencia(
  admin: ReturnType<typeof createAdminClient>,
  agenciaId: string | null,
  barcoId: string | null
): Promise<MediaAgenciaPortal | null> {
  if (!agenciaId || !barcoId) return null;

  const { data } = await admin
    .from('barco_media_agencia')
    .select('imagenes, incluir_fotos_armador, mostrar_ficha_pdf')
    .eq('agencia_id', agenciaId)
    .eq('barco_id', barcoId)
    .maybeSingle();

  if (!data) return null;

  return {
    imagenes: soloUrls(data.imagenes),
    incluir_fotos_armador: data.incluir_fotos_armador !== false,
    mostrar_ficha_pdf: data.mostrar_ficha_pdf !== false,
  };
}

/**
 * Selección de galería del agente VIP para este barco (`agencia_barco_media`,
 * 0046). Vacía cuando la agencia no es VIP o aún no ha personalizado nada.
 * Se lee con service role: el portal es público y solo expone URLs de fotos.
 */
async function cargarSeleccionVipPortal(
  admin: ReturnType<typeof createAdminClient>,
  agenciaId: string | null,
  barcoId: string | null
): Promise<string[]> {
  if (!agenciaId || !barcoId) return [];

  const { data } = await admin
    .from('agencia_barco_media')
    .select('seleccion_ordenada')
    .eq('agencia_id', agenciaId)
    .eq('barco_id', barcoId)
    .maybeSingle();

  return data ? soloUrls(data.seleccion_ordenada) : [];
}

/**
 * Enlace `https://wa.me/<numero>?text=…` del agente/agencia (Bloque 1).
 *
 * El mensaje se pre-rellena con el nombre del cliente, el barco, la fecha y la
 * referencia de la propuesta. El número sale de `empresas.whatsapp_comercial`
 * con respaldo en `cliente_contacto_telefono` (0046: botón visible también
 * para agencias `simple`) y se normaliza a dígitos internacionales.
 */
function construirWhatsappPortal(datos: {
  empresa: ContactoWhatsappAgencia | null;
  cliente: { nombre?: string; apellidos?: string } | null;
  barcoNombre: string;
  fecha: string;
  claveFranja: string;
  propuestaId: string;
}): string | null {
  const digitos = digitosWhatsappAgencia(datos.empresa);
  if (!digitos) return null;

  const nombreCliente = [datos.cliente?.nombre, datos.cliente?.apellidos]
    .filter((parte): parte is string => Boolean(parte && parte.trim()))
    .join(' ')
    .trim();

  const mensaje = [
    `Hola${nombreCliente ? `, soy ${nombreCliente}` : ''}.`,
    `Te escribo por la propuesta de ${datos.barcoNombre} del ${formatearFecha(datos.fecha)}`,
    `(${datos.claveFranja}).`,
    `Referencia: ${datos.propuestaId}`,
  ].join(' ');

  return enlaceWhatsapp(digitos, mensaje);
}

