import { notFound } from 'next/navigation';
import { Anchor, CheckCircle2, AlertTriangle, ExternalLink, MapPin } from 'lucide-react';
import { createAdminClient } from '@/utils/supabase-admin';
import { ERROR_CONSULTA_PUBLICA, leerUuidDeRuta } from '@/utils/validacion';
import {
  normalizarPuntoEmbarque,
  urlMapaAbrir,
  urlMapaEmbed,
} from '@/utils/punto-embarque';
import FooterLegal from '@/app/components/FooterLegal';

export const dynamic = 'force-dynamic';

/**
 * Pase de embarque público (v3 §5.2 paso 5 y §11).
 *
 * Destino del QR que recibe el cliente por email y del que se abre al escanearlo
 * desde la operación diaria. Solo datos operativos del titular (sin precios,
 * comisiones ni capitán).
 *
 * Fase 8: el token de la URL se valida con Zod antes de consultar y cualquier
 * error de base de datos se registra en el servidor sin mostrarse al visitante.
 * 0057: si el barco tiene punto de embarque (`barcos.embarque_*`), se muestra
 * la dirección, el mapa embebido y el botón «Open in Google Maps».
 */
export default async function CheckinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const tokenId = leerUuidDeRuta(token);
  if (!tokenId) notFound();

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return (
      <Contenedor titulo="Pase no disponible">
        <p className="text-sm text-slate-600">
          Falta configurar <code className="text-lux-ink">SUPABASE_SERVICE_ROLE_KEY</code> en el
          servidor.
        </p>
      </Contenedor>
    );
  }

  const { data: reserva, error: reservaError } = await admin
    .from('reservas')
    .select('id, status, fecha, clave_franja, barco_id, proposal_id, cliente_id')
    .eq('checkin_token', tokenId)
    .maybeSingle();

  if (reservaError) {
    console.error('Pase de embarque · reserva:', reservaError.message);
    return (
      <Contenedor titulo="Pase no disponible">
        <p className="text-sm text-slate-600">{ERROR_CONSULTA_PUBLICA}</p>
      </Contenedor>
    );
  }

  if (!reserva) notFound();

  const [{ data: barco }, { data: propuesta }, { data: cliente }, { data: franja }] =
    await Promise.all([
      reserva.barco_id
        ? admin
            .from('barcos')
            .select(
              'nombre, capacidad, imagenes, embarque_direccion, embarque_lat, embarque_lng, embarque_maps_url',
            )
            .eq('id', reserva.barco_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      reserva.proposal_id
        ? admin
            .from('propuestas')
            .select('agencia_id, empresas (nombre, brand_color, cliente_contacto_email)')
            .eq('id', reserva.proposal_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      reserva.cliente_id
        ? admin
            .from('clientes')
            .select('nombre, apellidos')
            .eq('id', reserva.cliente_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      admin
        .from('franjas_horarias')
        .select('hora_inicio, hora_fin')
        .eq('clave', reserva.clave_franja)
        .order('empresa_id', { nullsFirst: true })
        .limit(1)
        .maybeSingle(),
    ]);

  const agencia = (propuesta?.empresas ?? null) as {
    nombre?: string;
    brand_color?: string | null;
    cliente_contacto_email?: string | null;
  } | null;

  const estado = reserva.status ?? 'pendiente_pago';

  const valido = estado === 'confirmada' || estado === 'en_curso' || estado === 'completada';

  const titular = cliente
    ? `${cliente.nombre ?? ''} ${(cliente.apellidos ?? '').charAt(0)
        ? `${(cliente.apellidos ?? '').charAt(0)}.`
        : ''}`.trim()
    : null;

  const fecha = new Date(`${reserva.fecha}T12:00:00`).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const horario =
    franja?.hora_inicio && franja?.hora_fin
      ? `${franja.hora_inicio.slice(0, 5)} – ${franja.hora_fin.slice(0, 5)}`
      : reserva.clave_franja;

  // 0057: punto de embarque del barco (dirección + mapa + enlace a Google Maps).
  const puntoEmbarque = normalizarPuntoEmbarque(barco);
  const mapaEmbed = urlMapaEmbed(puntoEmbarque);
  const mapaAbrir = urlMapaAbrir(puntoEmbarque);

  return (
    <Contenedor
      titulo={agencia?.nombre ?? 'Boarding pass'}
      color={agencia?.brand_color ?? '#0284C7'}
      foto={barco?.imagenes?.[0] ?? null}
      subtitulo={barco?.nombre ?? null}
    >
      <div
        className={`mb-4 flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold ${
          valido
            ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
            : 'border border-amber-200 bg-amber-50 text-amber-800'
        }`}
      >
        {valido ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
        {reserva.status === 'en_curso'
          ? 'Boarding in progress'
          : valido
            ? 'Boarding pass valid'
            : `Status: ${estado.replace('_', ' ')}`}
      </div>

      <dl className="space-y-2 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-slate-500">Boat</dt>
          <dd className="text-lux-ink font-medium text-right">{barco?.nombre ?? '—'}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-slate-500">Date</dt>
          <dd className="text-lux-ink font-medium text-right capitalize">{fecha}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-slate-500">Time</dt>
          <dd className="text-lux-ink font-medium text-right">{horario}</dd>
        </div>
        {titular ? (
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">Holder</dt>
            <dd className="text-lux-ink font-medium text-right">{titular}</dd>
          </div>
        ) : null}
        {barco?.capacidad ? (
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">Capacity</dt>
            <dd className="text-lux-ink font-medium text-right">{barco.capacidad} pax</dd>
          </div>
        ) : null}
      </dl>

      {mapaEmbed || puntoEmbarque.direccion ? (
        <div data-seccion-tour="punto-embarque" className="mt-5 space-y-2">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <MapPin size={12} />
            Boarding point
          </p>
          {puntoEmbarque.direccion ? (
            <p className="text-sm leading-snug text-lux-ink">{puntoEmbarque.direccion}</p>
          ) : null}
          {mapaEmbed ? (
            <iframe
              title="Boarding point map"
              src={mapaEmbed}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              className="h-48 w-full rounded-xl border border-slate-900/10"
            />
          ) : null}
          {mapaAbrir ? (
            <a
              href={mapaAbrir}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-900/10 bg-white px-3 py-2 text-xs font-semibold text-lux-ink transition hover:bg-slate-50"
            >
              <ExternalLink size={14} />
              Open in Google Maps
            </a>
          ) : null}
        </div>
      ) : null}

      <p className="text-[11px] text-slate-500 mt-5 leading-snug">
        Show this pass to the crew when boarding. Contact:{' '}
        {agencia?.cliente_contacto_email ?? 'your charter company'}.
      </p>
    </Contenedor>
  );
}

function Contenedor({
  titulo,
  color = '#0284C7',
  foto = null,
  subtitulo = null,
  children,
}: {
  titulo: string;
  color?: string;
  foto?: string | null;
  subtitulo?: string | null;
  children: React.ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10 text-lux-ink">
      <div className="pointer-events-none absolute -left-16 -top-20 h-64 w-64 rounded-full bg-lux-turquoise/12 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-16 h-72 w-72 rounded-full bg-lux-champagne/18 blur-3xl" />
      <div className="card-luxury relative w-full max-w-sm overflow-hidden">
        <div
          className="relative overflow-hidden p-5 text-center text-white"
          style={{ backgroundColor: color }}
        >
          {foto ? (
            <>
              {/* Foto principal del barco (galería del armador, Fase 5) */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={foto}
                alt=""
                aria-hidden="true"
                className="absolute inset-0 h-full w-full object-cover"
                loading="eager"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/45 to-black/25" />
            </>
          ) : null}
          <div className="relative">
            <Anchor size={24} className="mx-auto mb-2" />
            <h1 className="font-display text-lg font-semibold tracking-tight">{titulo}</h1>
            {subtitulo ? (
              <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/85">
                {subtitulo}
              </p>
            ) : null}
          </div>
        </div>
        <div className="p-5">{children}</div>
      </div>
      <FooterLegal className="absolute inset-x-0 bottom-2" />
    </div>
  );
}
