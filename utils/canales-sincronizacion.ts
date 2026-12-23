import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { Database, Json } from '@/utils/database.types';
import { descargarIcal, diasCubiertosPorEvento, parsearEventosIcs } from '@/utils/ical-entrante';
import { TBC_MINUTOS_DEFECTO } from '@/utils/brief-v1';
import { urlPortalCliente } from '@/utils/emails';
import { calculateFinalPrice, findApplicableRate, type Rate } from '@/utils/pricing';

/**
 * Sincronización ENTRANTE de canales (THE TRIBE Bloque E, 0042).
 * - `canales_feeds_ical`: calendarios `.ics` que publican Click&Boat, Viator o
 *   terceros. THE TRIBE los descarga y bloquea `disponibilidad`.
 * - `reservas_externas`: una fila por reserva/bloqueo externo (origen `ical` o
 *   `webhook`). Cada bloqueo de `disponibilidad` apunta a su fila con
 *   `reserva_externa_id`, así al cancelar se liberan solo esas franjas.
 * - El webhook (`POST /api/canales/reservas`) se autentica con `canales_api_keys`.
 *   Desde 0050 acepta `estado: 'tbc' | 'confirmada' | 'cancelada'` y
 *   `expira_el`: un TBC (`reservas_externas.expira_el`, por defecto
 *   `config_armador.minutos_tbc` o 4320 min) retiene las franjas en
 *   `disponibilidad` con `estado = 'tbc'` y `expires_at`; confirmar lo promueve
 *   a `reservado` sin expiración y cancelar (o vencer) lo libera.
 * - 0054: el webhook acepta además `pasajeros`, `experiencia`, `extras_ids` y
 *   `moneda` (EUR/USD/GBP). El importe oficial se recalcula en servidor con
 *   `tarifas` del barco (misma lógica que propuestas: duración de la franja ×
 *   temporada que cubre la fecha) + extras de pago de la empresa; si no hay
 *   tarifa aplicable se mantiene `importe` como respaldo. Ese total es el que
 *   se guarda en `reservas_externas.importe` y el que cobra el portal
 *   (`propuestas.base_price` + `extras_price` = `total_price`).
 *
 * Los bloqueos externos confirmados se guardan con `estado = 'reservado'` y
 * `franja_id` NULL: el índice único `(barco_id, fecha, franja_id)` no choca con
 * las reservas reales, que sí rellenan `franja_id`.
 */

type Admin = SupabaseClient<Database>;

export type FeedEntrante = Database['public']['Tables']['canales_feeds_ical']['Row'];
export type ReservaExterna = Database['public']['Tables']['reservas_externas']['Row'];

export type ResumenFeed = {
  feedId: string;
  nombre: string;
  barcoId: string;
  plataforma: string;
  ok: boolean;
  error: string | null;
  eventos: number;
  bloqueos: number;
  cancelados: number;
};

export type ResumenSincronizacion = {
  feeds: number;
  eventos: number;
  bloqueos: number;
  cancelados: number;
  errores: number;
  detalles: ResumenFeed[];
};

export type ResultadoSincronizacion =
  | { ok: true; resumen: ResumenSincronizacion }
  | { ok: false; error: string };

function hoyISO(): string {
  return new Date().toISOString().slice(0, 10);
}

const dosDigitos = (n: number) => String(n).padStart(2, '0');

/** Días naturales entre dos fechas `YYYY-MM-DD` (ambas incluidas), acotado. */
export function diasDelRango(desde: string, hasta: string, maximoDias = 120): string[] {
  const dias: string[] = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) return dias;
  const [a1, m1, d1] = desde.split('-').map(Number);
  const [a2, m2, d2] = hasta.split('-').map(Number);
  let cursor = Date.UTC(a1, m1 - 1, d1);
  const fin = Date.UTC(a2, m2 - 1, d2);
  if (!Number.isFinite(cursor) || !Number.isFinite(fin) || cursor > fin) return dias;
  while (cursor <= fin && dias.length < maximoDias) {
    const f = new Date(cursor);
    dias.push(`${f.getUTCFullYear()}-${dosDigitos(f.getUTCMonth() + 1)}-${dosDigitos(f.getUTCDate())}`);
    cursor += 24 * 60 * 60 * 1000;
  }
  return dias;
}

/** Franjas que hay que bloquear: las propias de la empresa mandan sobre el catálogo global. */
async function clavesDeBloqueo(admin: Admin, empresaId: string): Promise<string[]> {
  const { data } = await admin
    .from('franjas_horarias')
    .select('clave, empresa_id')
    .or(`empresa_id.eq.${empresaId},empresa_id.is.null`);
  const propias = new Set<string>();
  const globales = new Set<string>();
  for (const fila of data ?? []) {
    const clave = (fila.clave ?? '').trim();
    if (!clave) continue;
    if (fila.empresa_id === empresaId) propias.add(clave);
    else globales.add(clave);
  }
  return [...(propias.size > 0 ? propias : globales)].sort();
}

type ChoqueFranja = { fecha: string; clave_franja: string };

const mensajeChoque = (choque: ChoqueFranja) =>
  `La franja ${choque.fecha} · ${choque.clave_franja} del barco ya está ocupada por una reserva real o un TBC de agencia en THE TRIBE.`;

/**
 * Busca la primera franja del rango ocupada por una reserva real (`reservado`)
 * o por un TBC de agencia (`tbc` con `agencia_reservada_id`). Los TBC de canal
 * y los bloqueos manuales sí se pueden reescribir.
 */
async function buscarChoqueDeFranjas(
  admin: Admin,
  datos: { barcoId: string; dias: string[]; claves: string[]; reservaExternaId?: string }
): Promise<{ ok: true; choque: ChoqueFranja | null } | { ok: false; error: string }> {
  if (datos.dias.length === 0 || datos.claves.length === 0) return { ok: true, choque: null };
  const { data, error } = await admin
    .from('disponibilidad')
    .select('fecha, clave_franja, estado, agencia_reservada_id, reserva_externa_id')
    .eq('barco_id', datos.barcoId)
    .in('fecha', datos.dias)
    .in('clave_franja', datos.claves);
  if (error) return { ok: false, error: error.message };
  const fila = (data ?? []).find(
    (f) =>
      f.reserva_externa_id !== (datos.reservaExternaId ?? null) &&
      (f.estado === 'reservado' || (f.estado === 'tbc' && f.agencia_reservada_id !== null))
  );
  return { ok: true, choque: fila ? { fecha: fila.fecha, clave_franja: fila.clave_franja } : null };
}

/** Marca las franjas de un rango de días como ocupadas por una reserva externa. */
async function aplicarBloqueos(
  admin: Admin,
  datos: {
    barcoId: string;
    reservaExternaId: string;
    dias: string[];
    claves: string[];
    /** `tbc` (0050): retención temporal con `expires_at`; `reservado`: confirmada. */
    estadoBloqueo?: 'reservado' | 'tbc';
    expiresAt?: string | null;
  }
): Promise<{ ok: true; filas: number } | { ok: false; error: string }> {
  if (datos.claves.length === 0) {
    return { ok: false, error: 'La empresa no tiene franjas horarias configuradas para bloquear.' };
  }
  const choque = await buscarChoqueDeFranjas(admin, {
    barcoId: datos.barcoId,
    dias: datos.dias,
    claves: datos.claves,
    reservaExternaId: datos.reservaExternaId,
  });
  if (!choque.ok) return choque;
  if (choque.choque) return { ok: false, error: mensajeChoque(choque.choque) };
  const estadoBloqueo = datos.estadoBloqueo ?? 'reservado';
  const filas = datos.dias.flatMap((fecha) =>
    datos.claves.map((clave_franja) => ({
      barco_id: datos.barcoId,
      fecha,
      clave_franja,
      estado: estadoBloqueo,
      reserva_externa_id: datos.reservaExternaId,
      expires_at: estadoBloqueo === 'tbc' ? (datos.expiresAt ?? null) : null,
      agencia_reservada_id: null,
    }))
  );
  if (filas.length === 0) return { ok: true, filas: 0 };
  const { data, error } = await admin
    .from('disponibilidad')
    .upsert(filas, { onConflict: 'barco_id,fecha,clave_franja' })
    .select('id');
  if (error) return { ok: false, error: error.message };
  return { ok: true, filas: data?.length ?? 0 };
}

/** Libera las franjas bloqueadas por una reserva externa (cancelación). */
export async function liberarBloqueosDeReserva(admin: Admin, reservaExternaId: string): Promise<number> {
  const { data, error } = await admin
    .from('disponibilidad')
    .delete()
    .eq('reserva_externa_id', reservaExternaId)
    .select('id');
  if (error) return 0;
  return data?.length ?? 0;
}

/** Descarga un feed, guarda sus eventos y bloquea la disponibilidad. */
async function sincronizarUnFeed(admin: Admin, feed: FeedEntrante): Promise<ResumenFeed> {
  const sello = new Date().toISOString();
  const base = { feedId: feed.id, nombre: feed.nombre, barcoId: feed.barco_id, plataforma: feed.plataforma };
  const descarga = await descargarIcal(feed.url_ical);
  if (!descarga.ok) {
    await admin
      .from('canales_feeds_ical')
      .update({ ultima_sincronizacion_el: sello, ultimo_estado: 'error', ultimo_error: descarga.error, updated_at: sello })
      .eq('id', feed.id);
    return { ...base, ok: false, error: descarga.error, eventos: 0, bloqueos: 0, cancelados: 0 };
  }

  const eventos = parsearEventosIcs(descarga.texto);
  const claves = await clavesDeBloqueo(admin, feed.empresa_id);
  const errores: string[] = [];
  const vistos = new Set<string>();
  let bloqueos = 0;
  let cancelados = 0;

  for (const evento of eventos) {
    const dias = diasCubiertosPorEvento(evento);
    if (dias.length === 0) continue;
    const uid = evento.uid.slice(0, 300);
    vistos.add(uid);
    const cancelada = evento.estado === 'cancelado';
    const { data: fila, error } = await admin
      .from('reservas_externas')
      .upsert(
        {
          empresa_id: feed.empresa_id,
          barco_id: feed.barco_id,
          feed_id: feed.id,
          plataforma: feed.plataforma,
          uid_externo: uid,
          resumen: evento.resumen,
          fecha_inicio: dias[0],
          fecha_fin: dias[dias.length - 1],
          hora_inicio: evento.todoElDia ? null : evento.inicio.hora,
          hora_fin: evento.todoElDia ? null : evento.fin.hora,
          clave_franja: claves.length === 1 ? claves[0] : null,
          estado: cancelada ? 'cancelada' : 'confirmada',
          origen: 'ical',
          datos_origen: { ...evento } as unknown as Json,
          expira_el: null,
          updated_at: sello,
        },
        { onConflict: 'barco_id,plataforma,uid_externo' }
      )
      .select('id')
      .single();
    if (error || !fila) {
      errores.push(error?.message ?? 'No se pudo guardar el evento del feed.');
      continue;
    }
    if (cancelada) {
      await liberarBloqueosDeReserva(admin, fila.id);
      cancelados += 1;
      continue;
    }
    const bloqueo = await aplicarBloqueos(admin, {
      barcoId: feed.barco_id,
      reservaExternaId: fila.id,
      dias,
      claves,
    });
    if (!bloqueo.ok) {
      errores.push(bloqueo.error);
      continue;
    }
    bloqueos += bloqueo.filas;
  }

  // Reservas vigentes del feed que ya no están en el .ics: se cancelaron en el canal.
  const { data: vigentes } = await admin
    .from('reservas_externas')
    .select('id, uid_externo')
    .eq('feed_id', feed.id)
    .eq('estado', 'confirmada')
    .gte('fecha_fin', hoyISO());
  for (const previa of vigentes ?? []) {
    if (vistos.has(previa.uid_externo)) continue;
    await admin.from('reservas_externas').update({ estado: 'cancelada', updated_at: sello }).eq('id', previa.id);
    await liberarBloqueosDeReserva(admin, previa.id);
    cancelados += 1;
  }

  const ok = errores.length === 0;
  await admin
    .from('canales_feeds_ical')
    .update({
      ultima_sincronizacion_el: sello,
      ultimo_estado: ok ? 'ok' : 'error',
      ultimo_error: ok ? null : errores.slice(0, 3).join(' · ').slice(0, 500),
      ultimo_resumen: { eventos: eventos.length, bloqueos, cancelados, errores: errores.length } as unknown as Json,
      updated_at: sello,
    })
    .eq('id', feed.id);

  return { ...base, ok, error: ok ? null : (errores[0] ?? null), eventos: eventos.length, bloqueos, cancelados };
}

/** Sincroniza todos los feeds activos de la empresa (o solo uno si se indica `feedId`). */
export async function sincronizarFeedsEmpresa(
  admin: Admin,
  empresaId: string,
  feedId?: string
): Promise<ResultadoSincronizacion> {
  let consulta = admin
    .from('canales_feeds_ical')
    .select('*')
    .eq('empresa_id', empresaId)
    .eq('activo', true)
    .order('created_at', { ascending: true });
  if (feedId) consulta = consulta.eq('id', feedId);
  const { data, error } = await consulta;
  if (error) return { ok: false, error: error.message };
  const feeds = data ?? [];
  if (feeds.length === 0) {
    return {
      ok: false,
      error: feedId
        ? 'Ese calendario entrante no existe o está desactivado.'
        : 'No hay calendarios entrantes activos. Añade el primero para sincronizar.',
    };
  }
  const detalles: ResumenFeed[] = [];
  for (const feed of feeds) detalles.push(await sincronizarUnFeed(admin, feed));
  return {
    ok: true,
    resumen: {
      feeds: detalles.length,
      eventos: detalles.reduce((total, d) => total + d.eventos, 0),
      bloqueos: detalles.reduce((total, d) => total + d.bloqueos, 0),
      cancelados: detalles.reduce((total, d) => total + d.cancelados, 0),
      errores: detalles.filter((d) => !d.ok).length,
      detalles,
    },
  };
}

/**
 * Sincroniza TODOS los feeds activos de la plataforma (cron de plataforma 0043,
 * `pg_cron` cada 5 minutos vía `POST /api/canales/sincronizar` con el secreto
 * `CRON_SECRET`). Si no hay feeds activos devuelve resumen vacío en vez de error.
 */
export async function sincronizarTodosLosFeeds(admin: Admin): Promise<ResultadoSincronizacion> {
  const { data, error } = await admin
    .from('canales_feeds_ical')
    .select('*')
    .eq('activo', true)
    .order('created_at', { ascending: true });
  if (error) return { ok: false, error: error.message };
  const feeds = data ?? [];
  const detalles: ResumenFeed[] = [];
  for (const feed of feeds) detalles.push(await sincronizarUnFeed(admin, feed));
  return {
    ok: true,
    resumen: {
      feeds: detalles.length,
      eventos: detalles.reduce((total, d) => total + d.eventos, 0),
      bloqueos: detalles.reduce((total, d) => total + d.bloqueos, 0),
      cancelados: detalles.reduce((total, d) => total + d.cancelados, 0),
      errores: detalles.filter((d) => !d.ok).length,
      detalles,
    },
  };
}

/** Cancela las reservas externas vivas de un feed y libera sus bloqueos. */
export async function cancelarReservasDeFeed(admin: Admin, feedId: string): Promise<number> {
  const sello = new Date().toISOString();
  const { data } = await admin
    .from('reservas_externas')
    .select('id')
    .eq('feed_id', feedId)
    .eq('estado', 'confirmada');
  let canceladas = 0;
  for (const fila of data ?? []) {
    await admin.from('reservas_externas').update({ estado: 'cancelada', updated_at: sello }).eq('id', fila.id);
    await liberarBloqueosDeReserva(admin, fila.id);
    canceladas += 1;
  }
  return canceladas;
}

const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fechaRe = /^\d{4}-\d{2}-\d{2}$/;
const horaRe = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

/** Cuerpo del webhook `POST /api/canales/reservas` (validado con Zod). */
export const reservaExternaWebhookSchema = z.object({
  uid_externo: z.string().trim().min(1, 'uid_externo es obligatorio').max(300, 'uid_externo demasiado largo'),
  barco_id: z.string().regex(uuidRe, 'barco_id debe ser un UUID'),
  plataforma: z.string().trim().min(1).max(60).optional(),
  resumen: z.string().trim().max(200).optional(),
  cliente_nombre: z.string().trim().max(160).optional(),
  cliente_email: z.string().trim().max(200).optional(),
  /** 0053: teléfono opcional para reutilizar la ficha del cliente en el checkout. */
  cliente_telefono: z.string().trim().max(40).optional(),
  fecha_inicio: z.string().regex(fechaRe, 'fecha_inicio debe ser AAAA-MM-DD'),
  fecha_fin: z.string().regex(fechaRe, 'fecha_fin debe ser AAAA-MM-DD').optional(),
  hora_inicio: z.string().regex(horaRe, 'hora_inicio debe ser HH:MM').optional(),
  hora_fin: z.string().regex(horaRe, 'hora_fin debe ser HH:MM').optional(),
  clave_franja: z.string().trim().min(1).max(120).optional(),
  importe: z.coerce.number().min(0, 'importe no puede ser negativo').max(999_999).optional(),
  /** 0053: multimoneda EUR/USD/GBP (se guarda en mayúsculas y Stripe cobra en minúsculas). */
  moneda: z
    .string()
    .trim()
    .transform((valor) => valor.toUpperCase())
    .refine(
      (valor) => valor === 'EUR' || valor === 'USD' || valor === 'GBP',
      'moneda debe ser EUR, USD o GBP'
    )
    .optional(),
  /** 0054: pasajeros, experiencia y extras de pago para recalcular el total en servidor. */
  pasajeros: z.coerce
    .number()
    .int('pasajeros debe ser un entero')
    .min(1, 'pasajeros debe ser al menos 1')
    .max(500, 'pasajeros no puede superar 500')
    .optional(),
  experiencia: z.string().trim().max(160, 'experiencia demasiado larga').optional(),
  extras_ids: z
    .array(z.string().regex(uuidRe, 'cada extra de extras_ids debe ser un UUID'))
    .max(20, 'extras_ids admite como máximo 20 extras')
    .optional(),
  /** 0050: `tbc` retiene la franja temporalmente; `confirmada` la bloquea; `cancelada` la libera. */
  estado: z.enum(['tbc', 'confirmada', 'cancelada']).optional(),
  /** 0050: vencimiento del TBC en ISO 8601 (por defecto, `config_armador.minutos_tbc`). */
  expira_el: z
    .string()
    .trim()
    .min(1, 'expira_el no puede estar vacío')
    .refine((valor) => !Number.isNaN(Date.parse(valor)), 'expira_el debe ser una fecha ISO 8601')
    .optional(),
});
export type ReservaExternaWebhookInput = z.infer<typeof reservaExternaWebhookSchema>;

export type ReservaExternaAplicada = {
  id: string;
  barco_id: string;
  plataforma: string;
  uid_externo: string;
  estado: 'tbc' | 'confirmada' | 'cancelada';
  fecha_inicio: string;
  fecha_fin: string;
  franjas: string[];
  bloqueos: number;
  /** 0050: vencimiento del TBC; `null` en confirmadas y canceladas. */
  expira_el: string | null;
  /** 0053: propuesta de checkout enlazada al TBC (`/client/[id]`); `null` si no aplica. */
  propuesta_id: string | null;
  /** 0053: URL del portal del cliente para cobrar el TBC; `null` si no hay importe/franja. */
  checkout_url: string | null;
  /** 0054: moneda oficial del TBC (EUR/USD/GBP). */
  moneda: 'EUR' | 'USD' | 'GBP';
  /** 0054: importe oficial; recalculado con tarifas + extras o el `importe` de respaldo. */
  importe: number | null;
  /** 0054: desglose del importe oficial (tarifa base con descuento y extras de pago). */
  importe_base: number | null;
  importe_extras: number;
  /** 0054: origen del importe: `tarifas` (recalculado), `importe` (respaldo) o `ninguna`. */
  fuente_precio: 'tarifas' | 'importe' | 'ninguna';
  /** 0054: datos de la ficha de reserva reenviados por el canal. */
  pasajeros: number | null;
  experiencia: string | null;
  extras_ids: string[];
};

export type ResultadoWebhook =
  | { ok: true; data: ReservaExternaAplicada }
  | { ok: false; error: string; estadoHttp: number };

/**
 * Alta, confirmación, retención TBC o cancelación de una reserva externa desde
 * el webhook del canal: guarda `reservas_externas`, bloquea (o libera) la
 * disponibilidad del barco y deja el evento en `movimientos_historial`.
 */
export async function aplicarReservaExternaWebhook(
  admin: Admin,
  empresaId: string,
  entrada: ReservaExternaWebhookInput
): Promise<ResultadoWebhook> {
  const { data: barco } = await admin
    .from('barcos')
    .select('id, empresa_id, nombre')
    .eq('id', entrada.barco_id)
    .maybeSingle();
  if (!barco || barco.empresa_id !== empresaId) {
    return { ok: false, error: 'El barco no existe o no pertenece a la empresa de la API key.', estadoHttp: 404 };
  }

  const dias = diasDelRango(entrada.fecha_inicio, entrada.fecha_fin ?? entrada.fecha_inicio);
  if (dias.length === 0) {
    return { ok: false, error: 'Rango de fechas no válido: fecha_fin no puede ser anterior a fecha_inicio.', estadoHttp: 400 };
  }

  const configuradas = await clavesDeBloqueo(admin, empresaId);
  const pedida = entrada.clave_franja?.trim() || null;
  if (pedida && configuradas.length > 0 && !configuradas.includes(pedida)) {
    return { ok: false, error: `clave_franja «${pedida}» no existe en las franjas de la empresa.`, estadoHttp: 400 };
  }
  const claves = pedida ? [pedida] : configuradas;
  const estado = entrada.estado ?? 'confirmada';
  const plataforma = entrada.plataforma?.trim() || 'Canal externo';
  const sello = new Date().toISOString();
  const moneda = normalizarMonedaCanal(entrada.moneda);
  const claveFranjaPrecio = pedida ?? (claves.length === 1 ? claves[0] : null);
  const extrasIds = Array.from(new Set(entrada.extras_ids ?? []));

  // 0050: retención TBC. Vale `expira_el` si llega; si no, se suma
  // `config_armador.minutos_tbc` (4320 min = 72 h por defecto, Brief v1.0).
  let expiraEl: string | null = null;
  if (estado === 'tbc') {
    if (entrada.expira_el) {
      expiraEl = new Date(entrada.expira_el).toISOString();
    } else {
      const minutos = await minutosTbcDeEmpresa(admin, empresaId);
      expiraEl = new Date(Date.now() + minutos * 60_000).toISOString();
    }
    if (new Date(expiraEl).getTime() <= Date.now()) {
      return { ok: false, error: 'expira_el debe ser una fecha futura cuando estado es tbc.', estadoHttp: 400 };
    }
  }

  // 0050: no se pisa una reserva real ni un TBC de agencia; se responde 409.
  if (estado !== 'cancelada') {
    const choque = await buscarChoqueDeFranjas(admin, { barcoId: barco.id, dias, claves });
    if (!choque.ok) return { ok: false, error: choque.error, estadoHttp: 500 };
    if (choque.choque) return { ok: false, error: mensajeChoque(choque.choque), estadoHttp: 409 };
  }

  // 0054: total oficial en servidor antes de crear/reutilizar el TBC y la
  // propuesta. Con tarifa aplicable (`tarifas` del barco × duración de la
  // franja × temporada que cubre la fecha) se recalcula base con descuento +
  // extras de pago de la empresa; sin tarifa para esa combinación se mantiene
  // el `importe` que envía el canal como respaldo.
  const precioCanal =
    estado === 'cancelada'
      ? null
      : await calcularPrecioCanal(admin, {
          empresaId,
          barcoId: barco.id,
          fecha: dias[0],
          claveFranja: claveFranjaPrecio,
          importeRespaldo: entrada.importe ?? null,
          extrasIds,
        });
  const importeOficial = precioCanal ? precioCanal.total : importeDeRespaldo(entrada.importe);
  const fuentePrecio = precioCanal
    ? precioCanal.fuente
    : importeOficial != null && importeOficial > 0
      ? ('importe' as const)
      : ('ninguna' as const);

  const { data: fila, error } = await admin
    .from('reservas_externas')
    .upsert(
      {
        empresa_id: empresaId,
        barco_id: barco.id,
        feed_id: null,
        plataforma,
        uid_externo: entrada.uid_externo,
        resumen: entrada.resumen ?? null,
        cliente_nombre: entrada.cliente_nombre ?? null,
        cliente_email: entrada.cliente_email ?? null,
        fecha_inicio: dias[0],
        fecha_fin: dias[dias.length - 1],
        hora_inicio: entrada.hora_inicio ?? null,
        hora_fin: entrada.hora_fin ?? null,
        clave_franja: pedida,
        importe: importeOficial,
        moneda,
        estado,
        origen: 'webhook',
        datos_origen: entrada as unknown as Json,
        expira_el: expiraEl,
        updated_at: sello,
      },
      { onConflict: 'barco_id,plataforma,uid_externo' }
    )
    .select('id')
    .single();
  if (error || !fila) {
    return { ok: false, error: error?.message ?? 'No se pudo guardar la reserva externa.', estadoHttp: 500 };
  }

  const base = {
    id: fila.id,
    barco_id: barco.id,
    plataforma,
    uid_externo: entrada.uid_externo,
    estado,
    fecha_inicio: dias[0],
    fecha_fin: dias[dias.length - 1],
    franjas: claves,
    expira_el: expiraEl,
    propuesta_id: null as string | null,
    checkout_url: null as string | null,
    moneda,
    importe: importeOficial,
    importe_base: precioCanal ? precioCanal.base : null,
    importe_extras: precioCanal ? precioCanal.extras : 0,
    fuente_precio: fuentePrecio,
    pasajeros: entrada.pasajeros ?? null,
    experiencia: entrada.experiencia?.trim() || null,
    extras_ids: extrasIds,
  };
  const rango = dias[0] === dias[dias.length - 1] ? dias[0] : `${dias[0]} → ${dias[dias.length - 1]}`;

  if (estado === 'cancelada') {
    await liberarBloqueosDeReserva(admin, fila.id);
    await registrarHistorialCanal(admin, {
      empresaId,
      categoria: 'cancelacion',
      titulo: `Reserva de canal cancelada · ${plataforma}`,
      detalle: `Barco ${barco.nombre} · ${rango} · uid ${entrada.uid_externo} · franjas liberadas.`,
      actor: plataforma,
    });
    return { ok: true, data: { ...base, bloqueos: 0 } };
  }

  // Se recrean las franjas de la reserva: limpia retenciones previas y permite
  // pasar de TBC a confirmada (o corregir fechas) sin dejar bloqueos huérfanos.
  await liberarBloqueosDeReserva(admin, fila.id);
  const bloqueo = await aplicarBloqueos(admin, {
    barcoId: barco.id,
    reservaExternaId: fila.id,
    dias,
    claves,
    estadoBloqueo: estado === 'tbc' ? 'tbc' : 'reservado',
    expiresAt: expiraEl,
  });
  if (!bloqueo.ok) return { ok: false, error: bloqueo.error, estadoHttp: 400 };

  await registrarHistorialCanal(admin, {
    empresaId,
    categoria: 'reserva',
    titulo:
      estado === 'tbc'
        ? `Bloqueo TBC de canal · ${plataforma}`
        : `Reserva de canal confirmada · ${plataforma}`,
    detalle:
      estado === 'tbc'
        ? `Barco ${barco.nombre} · ${rango} · uid ${entrada.uid_externo} · retención hasta ${expiraEl} (${bloqueo.filas} franja(s)).`
        : `Barco ${barco.nombre} · ${rango} · uid ${entrada.uid_externo} · ${bloqueo.filas} franja(s) bloqueada(s).`,
    actor: plataforma,
  });

  // 0053 · Checkout del TBC de canal: con franja concreta e importe > 0 se crea
  // (o reutiliza) la propuesta enlazada y se devuelve el portal del cliente
  // para que pague en línea. Sin importe o con varias franjas queda solo el TBC.
  // 0054: el importe del portal es el total oficial recalculado en servidor.
  let checkout: { propuestaId: string; checkoutUrl: string } | null = null;
  if (estado === 'tbc' && precioCanal) {
    const totalCheckout = redondear2(Number(precioCanal.total ?? 0));
    if (claveFranjaPrecio && totalCheckout > 0) {
      checkout = await prepararCheckoutTbc(admin, {
        empresaId,
        barcoId: barco.id,
        reservaExternaId: fila.id,
        fecha: dias[0],
        claveFranja: claveFranjaPrecio,
        importeBase: redondear2(precioCanal.base ?? totalCheckout),
        extrasPrice: precioCanal.extras,
        total: totalCheckout,
        moneda,
        clienteNombre: entrada.cliente_nombre ?? null,
        clienteEmail: entrada.cliente_email ?? null,
        clienteTelefono: entrada.cliente_telefono ?? null,
      });
    }
  }

  return {
    ok: true,
    data: {
      ...base,
      bloqueos: bloqueo.filas,
      propuesta_id: checkout?.propuestaId ?? null,
      checkout_url: checkout?.checkoutUrl ?? null,
    },
  };
}

/**
 * 0053: propuesta de checkout para un TBC de canal.
 * - Si ya existe la propuesta enlazada (`propuestas.reserva_externa_id`) se
 *   reutiliza y, mientras no haya reserva pagada ni esté cerrada, se refresca
 *   fecha/franja/importe/moneda con lo que reenvía el canal.
 * - Si no existe, resuelve el cliente por email/teléfono dentro de la empresa
 *   (o lo da de alta) y crea la propuesta en estado `enviada`.
 */
async function prepararCheckoutTbc(
  admin: Admin,
  datos: DatosCheckoutCanal
): Promise<{ propuestaId: string; checkoutUrl: string } | null> {
  const { data: existente } = await admin
    .from('propuestas')
    .select('id, status')
    .eq('reserva_externa_id', datos.reservaExternaId)
    .maybeSingle();

  if (existente) {
    const { data: reservaActiva } = await admin
      .from('reservas')
      .select('id')
      .eq('proposal_id', existente.id)
      .limit(1)
      .maybeSingle();

    if (
      !reservaActiva &&
      existente.status !== 'rechazada' &&
      existente.status !== 'expirada'
    ) {
      const clienteId = await resolverClienteCanal(admin, datos);
      await admin
        .from('propuestas')
        .update({
          fecha: datos.fecha,
          clave_franja: datos.claveFranja,
          base_price: datos.importeBase,
          extras_price: datos.extrasPrice,
          total_price: datos.total,
          moneda: datos.moneda,
          ...(clienteId ? { cliente_id: clienteId } : {}),
        })
        .eq('id', existente.id);
    }
    return { propuestaId: existente.id, checkoutUrl: urlPortalCliente(existente.id) };
  }

  const clienteId = await resolverClienteCanal(admin, datos);
  const { data: creada, error } = await admin
    .from('propuestas')
    .insert({
      agencia_id: datos.empresaId,
      cliente_id: clienteId,
      barco_id: datos.barcoId,
      fecha: datos.fecha,
      clave_franja: datos.claveFranja,
      base_price: datos.importeBase,
      extras_price: datos.extrasPrice,
      total_price: datos.total,
      moneda: datos.moneda,
      status: 'enviada',
      reserva_externa_id: datos.reservaExternaId,
    })
    .select('id')
    .single();

  if (error || !creada) return null;
  return { propuestaId: creada.id, checkoutUrl: urlPortalCliente(creada.id) };
}

/** Redondeo monetario a 2 decimales (evita arrastrar céntimos de coma flotante). */
function redondear2(valor: number): number {
  return Math.round(valor * 100) / 100;
}

/** `importe` recibido del canal normalizado a 2 decimales (`null` si no llega). */
function importeDeRespaldo(valor: number | null | undefined): number | null {
  if (valor == null) return null;
  const numero = Number(valor);
  return Number.isFinite(numero) ? redondear2(numero) : null;
}

type PrecioCanal = {
  /** Tarifa base con descuento, o el `importe` de respaldo si no hay tarifa. */
  base: number | null;
  /** Suma de extras de pago seleccionados (0 si no hay tarifa o extras). */
  extras: number;
  /** Total oficial: `base + extras` con tarifa, o el `importe` de respaldo. */
  total: number | null;
  fuente: 'tarifas' | 'importe' | 'ninguna';
};

/**
 * 0054: recálculo en servidor del importe oficial de una reserva de canal.
 * - Con tarifa aplicable (`tarifas` del barco cuya `duracion_horas` coincide
 *   con la franja y cuya temporada cubre la fecha, igual que en propuestas) el
 *   total es `calculateFinalPrice(tarifa) + extras` de pago seleccionados.
 * - Sin tarifa para esa combinación se mantiene `importe` como respaldo.
 * - Los extras solo cuentan si son de la empresa del canal, están activos y no
 *   son gratuitos; los demás se ignoran.
 */
async function calcularPrecioCanal(
  admin: Admin,
  datos: {
    empresaId: string;
    barcoId: string;
    fecha: string;
    claveFranja: string | null;
    importeRespaldo: number | null;
    extrasIds: string[];
  }
): Promise<PrecioCanal> {
  const respaldo = importeDeRespaldo(datos.importeRespaldo);
  const sinTarifa = (): PrecioCanal => ({
    base: respaldo,
    extras: 0,
    total: respaldo,
    fuente: respaldo != null && respaldo > 0 ? 'importe' : 'ninguna',
  });

  if (!datos.claveFranja) return sinTarifa();

  const { data: tarifas } = await admin
    .from('tarifas')
    .select('id, barco_id, temporada_id, duracion_horas, price, discount_pct, temporadas (name, start_date, end_date)')
    .eq('barco_id', datos.barcoId);

  const tarifa = findApplicableRate(
    (tarifas ?? []) as unknown as Rate[],
    datos.barcoId,
    datos.fecha,
    datos.claveFranja
  );
  if (!tarifa) return sinTarifa();

  const base = redondear2(calculateFinalPrice(Number(tarifa.price), Number(tarifa.discount_pct ?? 0)));

  let extras = 0;
  if (datos.extrasIds.length > 0) {
    const { data: filas } = await admin
      .from('extras')
      .select('id, price')
      .in('id', datos.extrasIds)
      .eq('empresa_proveedora_id', datos.empresaId)
      .eq('is_active', true)
      .eq('es_gratuito', false);
    extras = redondear2((filas ?? []).reduce((suma, extra) => suma + Number(extra.price ?? 0), 0));
  }

  return { base, extras, total: redondear2(base + extras), fuente: 'tarifas' };
}

/** 0053: normaliza la moneda del canal a EUR/USD/GBP (desconocida ⇒ EUR). */
function normalizarMonedaCanal(valor: string | undefined): 'EUR' | 'USD' | 'GBP' {
  const mayus = (valor ?? 'EUR').trim().toUpperCase();
  return mayus === 'USD' || mayus === 'GBP' ? mayus : 'EUR';
}

type DatosCheckoutCanal = {
  empresaId: string;
  barcoId: string;
  reservaExternaId: string;
  fecha: string;
  claveFranja: string;
  /** 0054: tarifa base con descuento (sin extras). */
  importeBase: number;
  /** 0054: extras de pago sumados al total. */
  extrasPrice: number;
  /** 0054: total oficial que se cobra en el portal del cliente. */
  total: number;
  moneda: 'EUR' | 'USD' | 'GBP';
  clienteNombre: string | null;
  clienteEmail: string | null;
  clienteTelefono: string | null;
};

/**
 * 0053: cliente del checkout de canal por email o teléfono (dentro de la empresa
 * de la API key); si no existe y hay nombre, se crea la ficha.
 */
async function resolverClienteCanal(
  admin: Admin,
  datos: Pick<DatosCheckoutCanal, 'empresaId' | 'clienteNombre' | 'clienteEmail' | 'clienteTelefono'>
): Promise<string | null> {
  const email = datos.clienteEmail?.trim().toLowerCase() ?? '';
  const telefono = datos.clienteTelefono?.trim() ?? '';
  const nombre = datos.clienteNombre?.trim() ?? '';

  if (email) {
    const patron = email.replace(/[\\%_]/g, (caracter) => `\\${caracter}`);
    const { data } = await admin
      .from('clientes')
      .select('id')
      .eq('agencia_propietaria_id', datos.empresaId)
      .ilike('email', patron)
      .limit(1)
      .maybeSingle();
    if (data) return data.id;
  }

  if (telefono) {
    const { data } = await admin
      .from('clientes')
      .select('id')
      .eq('agencia_propietaria_id', datos.empresaId)
      .eq('phone', telefono)
      .limit(1)
      .maybeSingle();
    if (data) return data.id;
  }

  if (!nombre) return null;

  const partes = nombre.split(/\s+/);
  const nombrePila = partes.shift() ?? nombre;
  const { data: creado, error } = await admin
    .from('clientes')
    .insert({
      agencia_propietaria_id: datos.empresaId,
      nombre: nombrePila.slice(0, 120),
      apellidos: partes.join(' ').slice(0, 160),
      email: email || null,
      phone: telefono || null,
      consentimiento_rgpd: false,
    })
    .select('id')
    .single();

  if (error || !creado) return null;
  return creado.id;
}

/** Minutos de TBC configurados por el armador (cae a 4320 = 72 h del Brief v1.0). */
async function minutosTbcDeEmpresa(admin: Admin, empresaId: string): Promise<number> {
  const { data } = await admin
    .from('config_armador')
    .select('minutos_tbc')
    .eq('empresa_id', empresaId)
    .maybeSingle();
  const minutos = Number(data?.minutos_tbc ?? 0);
  return Number.isFinite(minutos) && minutos > 0 ? Math.trunc(minutos) : TBC_MINUTOS_DEFECTO;
}

/** Movimiento de historial del canal (auxiliar: nunca tumba la reserva externa). */
async function registrarHistorialCanal(
  admin: Admin,
  datos: {
    empresaId: string;
    categoria: 'reserva' | 'cancelacion';
    titulo: string;
    detalle: string;
    actor: string;
  }
): Promise<void> {
  try {
    await admin.from('movimientos_historial').insert({
      armador_id: datos.empresaId,
      categoria: datos.categoria,
      titulo: datos.titulo.slice(0, 200),
      detalle: datos.detalle.slice(0, 800),
      actor_nombre: datos.actor.slice(0, 120),
    });
  } catch {
    // El historial es auxiliar: nunca debe tumbar la reserva externa.
  }
}

/* -------------------------------------------------------------------------- */
/* Importador manual de `.ics` (Brief v1.0)                                    */
/* -------------------------------------------------------------------------- */

export type ResultadoImportacionIcs = {
  ok: boolean;
  error: string | null;
  eventos: number;
  bloqueos: number;
  omitidos: number;
};

/**
 * Importa un `.ics` pegado o subido a mano desde `/dashboard/canales`: guarda
 * una `reservas_externas` por evento (`origen = 'ical'`, `feed_id` NULL y la
 * plataforma indicada, por defecto `ical_manual`) y bloquea `disponibilidad` en
 * los días que ocupa cada evento. Los cancelados liberan sus bloqueos.
 */
export async function importarIcsManual(
  admin: Admin,
  datos: { empresaId: string; barcoId: string; plataforma: string; texto: string }
): Promise<ResultadoImportacionIcs> {
  const plataforma = datos.plataforma.trim().slice(0, 80) || 'ical_manual';
  const eventos = parsearEventosIcs(datos.texto);
  if (eventos.length === 0) {
    return {
      ok: false,
      error: 'El contenido no tiene ningún evento (VEVENT) válido.',
      eventos: 0,
      bloqueos: 0,
      omitidos: 0,
    };
  }

  const claves = await clavesDeBloqueo(admin, datos.empresaId);
  const sello = new Date().toISOString();
  let eventosImportados = 0;
  let bloqueos = 0;
  let omitidos = 0;
  let primerError: string | null = null;

  for (const evento of eventos) {
    const dias = diasCubiertosPorEvento(evento);
    if (dias.length === 0) {
      omitidos += 1;
      continue;
    }
    const uid = evento.uid.slice(0, 300);
    const cancelada = evento.estado === 'cancelado';
    const { data: fila, error } = await admin
      .from('reservas_externas')
      .upsert(
        {
          empresa_id: datos.empresaId,
          barco_id: datos.barcoId,
          feed_id: null,
          plataforma,
          uid_externo: uid,
          resumen: evento.resumen,
          fecha_inicio: dias[0],
          fecha_fin: dias[dias.length - 1],
          hora_inicio: evento.todoElDia ? null : evento.inicio.hora,
          hora_fin: evento.todoElDia ? null : evento.fin.hora,
          clave_franja: claves.length === 1 ? claves[0] : null,
          estado: cancelada ? 'cancelada' : 'confirmada',
          origen: 'ical',
          datos_origen: { ...evento } as unknown as Json,
          expira_el: null,
          updated_at: sello,
        },
        { onConflict: 'barco_id,plataforma,uid_externo' }
      )
      .select('id')
      .single();
    if (error || !fila) {
      omitidos += 1;
      primerError = primerError ?? (error?.message ?? 'No se pudo guardar el evento importado.');
      continue;
    }
    eventosImportados += 1;
    if (cancelada) {
      await liberarBloqueosDeReserva(admin, fila.id);
      continue;
    }
    const bloqueo = await aplicarBloqueos(admin, {
      barcoId: datos.barcoId,
      reservaExternaId: fila.id,
      dias,
      claves,
    });
    if (!bloqueo.ok) {
      primerError = primerError ?? bloqueo.error;
      continue;
    }
    bloqueos += bloqueo.filas;
  }

  return { ok: primerError === null, error: primerError, eventos: eventosImportados, bloqueos, omitidos };
}
