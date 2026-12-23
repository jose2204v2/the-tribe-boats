import 'server-only';

import { createHash, randomBytes } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/utils/database.types';
import { diasDelRango } from '@/utils/canales-sincronizacion';

/**
 * Canales externos (THE TRIBE Bloque E, 0039): Click&Boat y Viator.
 * - API keys de empresa (`canales_api_keys`): la clave completa se entrega una
 *   sola vez al crearla; en BD solo vive su SHA-256 hex.
 * - `GET /api/canales/flota` se autentica con Bearer o `x-api-key`.
 * - `GET /api/canales/ical/[token]` usa el token publico por barco.
 */
type Admin = SupabaseClient<Database>;

export type OcupacionCanales = {
  tipo: 'reserva' | 'tbc' | 'bloqueo';
  id: string;
  fecha: string;
  clave_franja: string;
  hora_inicio: string | null;
  hora_fin: string | null;
  estado: string;
  /** 0050: vencimiento de una retención TBC; `null` en reservas y bloqueos. */
  expira_el?: string | null;
};

export function hashClaveApi(clave: string): string {
  return createHash('sha256').update(clave).digest('hex');
}

export function generarClaveApi(): { clave: string; prefijo: string; hash: string } {
  const clave = `ttk_${randomBytes(24).toString('hex')}`;
  return { clave, prefijo: clave.slice(0, 12), hash: hashClaveApi(clave) };
}

export function generarTokenIcal(): string {
  return randomBytes(18).toString('hex');
}

function extraerClaveApi(headers: Headers): string | null {
  const auth = headers.get('authorization')?.trim() ?? '';
  if (/^Bearer\s+/i.test(auth)) {
    const valor = auth.replace(/^Bearer\s+/i, '').trim();
    if (valor) return valor;
  }
  const cabecera = headers.get('x-api-key')?.trim() ?? '';
  return cabecera || null;
}

/** Autentica una API key de canal; actualiza `ultimo_uso_el` si es valida. */
export async function autenticarApiKeyCanales(
  admin: Admin,
  headers: Headers
): Promise<{ empresaId: string; keyId: string } | null> {
  const clave = extraerClaveApi(headers);
  if (!clave) return null;
  const { data } = await admin
    .from('canales_api_keys')
    .select('id, empresa_id, activa')
    .eq('key_hash', hashClaveApi(clave))
    .maybeSingle();
  if (!data || !data.activa) return null;
  await admin.from('canales_api_keys').update({ ultimo_uso_el: new Date().toISOString() }).eq('id', data.id);
  return { empresaId: data.empresa_id, keyId: data.id };
}

function hoyISO(): string {
  return new Date().toISOString().slice(0, 10);
}

const fechaISORe = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Ocupaciones en tiempo real por barco: reservas confirmadas/en curso y
 * bloqueos de disponibilidad `tbc` (vigentes) o `bloqueado`, desde hoy.
 * Las horas salen de `franjas_horarias` (empresa activa manda sobre globales).
 * Desde 0050 los TBC recibidos por webhook (`reservas_externas.estado = 'tbc'`)
 * salen como `tipo: 'tbc'` con `estado: 'canal:<plataforma>'`, igual que en el
 * feed `.ics` y en `GET /api/canales/flota`.
 * 0054: acepta `rango` opcional (`desde`/`hasta` en AAAA-MM-DD) para acotar las
 * ocupaciones que publica `GET /api/canales/flota`; sin `hasta` se comporta
 * como antes (desde hoy, sin tope superior).
 */
export async function obtenerOcupaciones(
  admin: Admin,
  empresaId: string,
  barcoIds: string[],
  rango?: { desde?: string; hasta?: string }
): Promise<Map<string, OcupacionCanales[]>> {
  const mapa = new Map<string, OcupacionCanales[]>();
  if (barcoIds.length === 0) return mapa;
  const desde = rango?.desde && fechaISORe.test(rango.desde) ? rango.desde : hoyISO();
  const hasta = rango?.hasta && fechaISORe.test(rango.hasta) ? rango.hasta : null;
  const anadir = (barcoId: string | null, ocupacion: OcupacionCanales) => {
    if (!barcoId) return;
    const lista = mapa.get(barcoId) ?? [];
    lista.push(ocupacion);
    mapa.set(barcoId, lista);
  };

  const consultaReservas = admin
    .from('reservas')
    .select('id, barco_id, fecha, clave_franja, status')
    .in('barco_id', barcoIds)
    .in('status', ['confirmada', 'en_curso'])
    .gte('fecha', desde);
  const consultaDisponibilidad = admin
    .from('disponibilidad')
    .select('id, barco_id, fecha, clave_franja, estado, expires_at, reserva_externa_id')
    .in('barco_id', barcoIds)
    .in('estado', ['tbc', 'bloqueado'])
    .gte('fecha', desde);
  const consultaExternas = admin
    .from('reservas_externas')
    .select(
      'id, barco_id, plataforma, fecha_inicio, fecha_fin, hora_inicio, hora_fin, clave_franja, estado, expira_el'
    )
    .in('barco_id', barcoIds)
    .in('estado', ['confirmada', 'tbc'])
    .gte('fecha_fin', desde);

  const [{ data: franjas }, { data: reservas }, { data: disponibilidades }, { data: externas }] = await Promise.all([
    admin
      .from('franjas_horarias')
      .select('clave, hora_inicio, hora_fin, empresa_id')
      .or(`empresa_id.eq.${empresaId},empresa_id.is.null`),
    (hasta ? consultaReservas.lte('fecha', hasta) : consultaReservas)
      .order('fecha', { ascending: true })
      .limit(1000),
    (hasta ? consultaDisponibilidad.lte('fecha', hasta) : consultaDisponibilidad)
      .order('fecha', { ascending: true })
      .limit(1000),
    (hasta ? consultaExternas.lte('fecha_inicio', hasta) : consultaExternas)
      .order('fecha_inicio', { ascending: true })
      .limit(1000),
  ]);

  const horasPorClave = new Map<string, { inicio: string; fin: string }>();
  for (const fila of franjas ?? []) {
    if (fila.empresa_id === null && horasPorClave.has(fila.clave)) continue;
    horasPorClave.set(fila.clave, { inicio: fila.hora_inicio, fin: fila.hora_fin });
  }
  const horasDe = (clave: string) => {
    const franja = horasPorClave.get(clave);
    if (franja) return franja;
    const match = clave.match(/^(\d{2}:\d{2})-(\d{2}:\d{2})/);
    return match ? { inicio: match[1], fin: match[2] } : { inicio: '', fin: '' };
  };

  for (const r of reservas ?? []) {
    const horas = horasDe(r.clave_franja);
    anadir(r.barco_id, {
      tipo: 'reserva',
      id: r.id,
      fecha: r.fecha,
      clave_franja: r.clave_franja,
      hora_inicio: horas.inicio || null,
      hora_fin: horas.fin || null,
      estado: String(r.status ?? 'confirmada'),
    });
  }

  // 0050: plataforma de cada reserva externa para etiquetar sus bloqueos TBC.
  const externaPorId = new Map<string, { plataforma: string }>();
  for (const r of externas ?? []) externaPorId.set(r.id, { plataforma: r.plataforma });

  const ahora = Date.now();
  const tbcExternosConBloqueo = new Set<string>();
  for (const d of disponibilidades ?? []) {
    const esTbc = d.estado === 'tbc';
    const vigente =
      d.estado === 'bloqueado' ||
      (esTbc && (!d.expires_at || new Date(d.expires_at).getTime() > ahora));
    if (!vigente) continue;
    const externa = d.reserva_externa_id ? externaPorId.get(d.reserva_externa_id) : undefined;
    if (esTbc && d.reserva_externa_id && externa) tbcExternosConBloqueo.add(d.reserva_externa_id);
    const horas = horasDe(d.clave_franja);
    anadir(d.barco_id, {
      tipo: esTbc ? 'tbc' : 'bloqueo',
      id: d.id,
      fecha: d.fecha,
      clave_franja: d.clave_franja,
      hora_inicio: horas.inicio || null,
      hora_fin: horas.fin || null,
      estado: externa ? `canal:${externa.plataforma}` : String(d.estado),
      expira_el: esTbc ? d.expires_at : null,
    });
  }

  // Reservas entrantes de canales externos (0042): una ocupacion por dia. Los
  // TBC (0050) ya salen por `disponibilidad`; aquí solo si no tienen bloqueo.
  for (const r of externas ?? []) {
    const esTbc = r.estado === 'tbc';
    if (esTbc) {
      if (tbcExternosConBloqueo.has(r.id)) continue;
      if (r.expira_el && new Date(r.expira_el).getTime() <= ahora) continue;
    }
    const horas = r.clave_franja ? horasDe(r.clave_franja) : { inicio: '', fin: '' };
    const inicio = r.hora_inicio ? r.hora_inicio.slice(0, 5) : horas.inicio || null;
    const fin = r.hora_fin ? r.hora_fin.slice(0, 5) : horas.fin || null;
    for (const fecha of diasDelRango(r.fecha_inicio, r.fecha_fin, 90)) {
      if (fecha < desde) continue;
      if (hasta && fecha > hasta) continue;
      anadir(r.barco_id, {
        tipo: esTbc ? 'tbc' : 'reserva',
        id: `${r.id}#${fecha}`,
        fecha,
        clave_franja: r.clave_franja ?? '',
        hora_inicio: inicio,
        hora_fin: fin,
        estado: `canal:${r.plataforma}`,
        expira_el: esTbc ? r.expira_el : null,
      });
    }
  }

  for (const lista of mapa.values()) {
    lista.sort((a, b) => `${a.fecha}${a.hora_inicio ?? ''}`.localeCompare(`${b.fecha}${b.hora_inicio ?? ''}`));
  }
  return mapa;
}

/** Escapa un texto libre para iCalendar (RFC 5545). */
export function escaparTextoIcs(texto: string): string {
  return texto
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function dosDigitos(n: number): string {
  return String(n).padStart(2, '0');
}

function esHoraValidaIcs(hora: string): boolean {
  const match = hora.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return false;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  const ss = match[3] ? Number(match[3]) : 0;
  return hh <= 23 && mm <= 59 && ss <= 59;
}

/** `2026-12-15` + `10:00` (Europe/Ibiza) → `20261215T090000Z`; null si no vale. */
export function formatearFechaHoraIcs(fechaISO: string, hora: string | null | undefined): string | null {
  if (!hora || !esHoraValidaIcs(hora)) return null;
  const [anio, mes, dia] = fechaISO.split('-').map(Number);
  const [hh, mm] = hora.split(':').map(Number);
  if (![anio, mes, dia, hh, mm].every((v) => Number.isFinite(v))) return null;
  const localComoUtc = Date.UTC(anio, mes - 1, dia, hh, mm);
  const partes = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Ibiza',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(localComoUtc));
  const valor = (tipo: string) => Number(partes.find((p) => p.type === tipo)?.value ?? 0);
  const enZonaComoUtc = Date.UTC(valor('year'), valor('month') - 1, valor('day'), valor('hour'), valor('minute'), valor('second'));
  const utc = new Date(localComoUtc - (enZonaComoUtc - localComoUtc));
  return `${utc.getUTCFullYear()}${dosDigitos(utc.getUTCMonth() + 1)}${dosDigitos(utc.getUTCDate())}T${dosDigitos(utc.getUTCHours())}${dosDigitos(utc.getUTCMinutes())}${dosDigitos(utc.getUTCSeconds())}Z`;
}

/** Dia completo iCal: `20261215` → siguiente dia `20261216`. */
export function formatearDiaIcs(fechaISO: string): { inicio: string; fin: string } | null {
  const [anio, mes, dia] = fechaISO.split('-').map(Number);
  if (![anio, mes, dia].every((v) => Number.isFinite(v))) return null;
  const base = new Date(Date.UTC(anio, mes - 1, dia));
  const siguiente = new Date(base.getTime() + 24 * 60 * 60 * 1000);
  const fmt = (f: Date) => `${f.getUTCFullYear()}${dosDigitos(f.getUTCMonth() + 1)}${dosDigitos(f.getUTCDate())}`;
  return { inicio: fmt(base), fin: fmt(siguiente) };
}
