import { claveFranja, normalizarHora, type FranjaHoraria } from '@/utils/franjas';

/**
 * Horarios por tramos de temporada (v3 §4 #8 · migración `0043`).
 *
 * Cada tramo cubre un rango de fechas (`desde`–`hasta`) y define sus propias
 * franjas de salida, separadas en `half` (media jornada) y `full` (jornada
 * completa). El editor vive en `/dashboard/config` (solo admin de plataforma)
 * y `consultarFranjasDisponibles({ barcoId, fecha })` devuelve las franjas del
 * tramo vigente como horario oficial cuando la fecha cae dentro de él.
 *
 * Vive fuera de `app/actions/franjas.ts` porque un módulo `"use server"` solo
 * puede exportar funciones asíncronas.
 */

export type TipoFranjaTemporada = 'half' | 'full';

export const TIPOS_FRANJA_TEMPORADA: TipoFranjaTemporada[] = ['half', 'full'];

export const ETIQUETAS_TIPO_FRANJA: Record<TipoFranjaTemporada, string> = {
  half: 'Media jornada',
  full: 'Jornada completa',
};

export type FranjaTemporada = {
  id: string;
  tramoId: string;
  tipo: TipoFranjaTemporada;
  nombre: string;
  horaInicio: string;
  horaFin: string;
  nota: string | null;
  orden: number;
};

export type TramoTemporada = {
  id: string;
  temporada: number;
  nombre: string;
  desde: string;
  hasta: string;
  orden: number;
  activo: boolean;
  franjas: FranjaTemporada[];
};

/** Fila mínima de `temporada_tramos` que necesita la UI. */
export type TramoFila = {
  id: string;
  temporada: number;
  nombre: string;
  desde: string;
  hasta: string;
  orden: number;
  activo: boolean;
};

/** Fila mínima de `temporada_tramos_franjas` que necesita la UI. */
export type FranjaTramoFila = {
  id: string;
  tramo_id: string;
  tipo: string;
  nombre: string;
  hora_inicio: string;
  hora_fin: string;
  nota: string | null;
  orden: number;
};

export function filaAFranjaTemporada(fila: FranjaTramoFila): FranjaTemporada {
  return {
    id: fila.id,
    tramoId: fila.tramo_id,
    tipo: fila.tipo === 'full' ? 'full' : 'half',
    nombre: fila.nombre,
    horaInicio: normalizarHora(fila.hora_inicio),
    horaFin: normalizarHora(fila.hora_fin),
    nota: fila.nota,
    orden: fila.orden,
  };
}

/** Agrupa los tramos con sus franjas ordenadas (`orden`, luego hora). */
export function montarTramos(
  tramos: TramoFila[],
  franjas: FranjaTramoFila[]
): TramoTemporada[] {
  const porTramo = new Map<string, FranjaTemporada[]>();
  for (const fila of franjas) {
    const lista = porTramo.get(fila.tramo_id) ?? [];
    lista.push(filaAFranjaTemporada(fila));
    porTramo.set(fila.tramo_id, lista);
  }

  return [...tramos]
    .sort((a, b) => a.desde.localeCompare(b.desde) || a.orden - b.orden)
    .map((tramo) => ({
      ...tramo,
      franjas: (porTramo.get(tramo.id) ?? []).sort(
        (a, b) =>
          a.tipo.localeCompare(b.tipo) ||
          a.orden - b.orden ||
          a.horaInicio.localeCompare(b.horaInicio)
      ),
    }));
}

/** `2027-06-01` → `01/06/2027` (sin depender de zonas horarias). */
export function formatearFechaTramo(fecha: string): string {
  const [anio, mes, dia] = fecha.slice(0, 10).split('-');
  if (!anio || !mes || !dia) return fecha;
  return `${dia}/${mes}/${anio}`;
}

/** Tramo activo que cubre la fecha (`YYYY-MM-DD`), o `null` si ninguno. */
export function tramoVigente(
  tramos: TramoTemporada[],
  fecha: string | null | undefined
): TramoTemporada | null {
  const dia = (fecha ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return null;

  const encontrado = tramos.find(
    (tramo) => tramo.activo && tramo.desde <= dia && tramo.hasta >= dia
  );
  return encontrado ?? null;
}

/**
 * Convierte las franjas de un tramo al tipo que consume la UI (`FranjaHoraria`),
 * con la misma `clave` (`HH:MM-HH:MM (Nombre)`) que guarda `disponibilidad`.
 */
export function franjasTramoAFranjas(tramo: TramoTemporada): FranjaHoraria[] {
  return tramo.franjas.map((franja) => ({
    id: `tramo-${franja.id}`,
    empresaId: null,
    puerto: null,
    nombre: franja.nota ? `${franja.nombre} (${franja.nota})` : franja.nombre,
    clave: claveFranja(franja.nombre, franja.horaInicio, franja.horaFin),
    horaInicio: franja.horaInicio,
    horaFin: franja.horaFin,
  }));
}
