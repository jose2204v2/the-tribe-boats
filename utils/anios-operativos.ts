/**
 * 0059 · Organización dinámica por años.
 *
 * Fuente única de los años que ofrecen los selectores de
 * `/dashboard/reservations` y `/dashboard/finanzas`: los años con reservas en
 * BD (`public.anios_reservas()`, migración 0059) unidos siempre al año
 * calendario actual y al siguiente. Nada de años escritos a mano: cuando la
 * temporada 2028, 2029… tenga reservas o simplemente llegue el año, aparece
 * sola sin tocar código.
 */
import type { createClient } from "./client";

/** Cliente de Supabase del proyecto (navegador o servidor), ya tipado. */
type ClienteSupabase = ReturnType<typeof createClient>;

export type AniosDisponibles = {
  /** Años operativos (ascendente): con cualquier reserva + actual + siguiente. */
  operativos: number[];
  /** Años con reservas históricas importadas (descendente), para el archivo. */
  archivo: number[];
};

/** Fila de `public.anios_reservas()` (0059). */
type FilaAnioReservas = { anio: number | null; es_historica: boolean | null };

/** Año calendario actual: el «año operativo» de referencia. */
export function anioActual(hoy: Date = new Date()): number {
  return hoy.getFullYear();
}

/**
 * Construye las listas de años a partir de las filas de BD:
 *  - `operativos`: todos los años con reservas + año actual + año siguiente.
 *  - `archivo`: solo los años que tienen reservas históricas (`es_historica`).
 */
export function construirAniosDisponibles(
  filas: readonly FilaAnioReservas[],
  hoy: Date = new Date()
): AniosDisponibles {
  const actual = anioActual(hoy);
  const operativos = new Set<number>([actual, actual + 1]);
  const archivo = new Set<number>();

  for (const fila of filas) {
    const anio = Number(fila?.anio);
    if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) continue;
    operativos.add(anio);
    if (fila.es_historica) archivo.add(anio);
  }

  return {
    operativos: [...operativos].sort((a, b) => a - b),
    archivo: [...archivo].sort((a, b) => b - a),
  };
}

/** Lee los años con reservas de BD y los devuelve listos para los selectores. */
export async function obtenerAniosDisponibles(
  supabase: ClienteSupabase
): Promise<AniosDisponibles> {
  const { data, error } = await supabase.rpc("anios_reservas");
  if (error) {
    console.error("[anios-operativos] No se pudieron leer los años con reservas:", error.message);
    return construirAniosDisponibles([]);
  }
  return construirAniosDisponibles((data ?? []) as FilaAnioReservas[]);
}

/** Rango ISO completo de un ejercicio (`desde` / `hasta`) para filtrar por fecha. */
export function rangoDeAnio(anio: number): { desde: string; hasta: string } {
  return { desde: `${anio}-01-01`, hasta: `${anio}-12-31` };
}

/** Rango ISO que cubre todos los años recibidos (para el selector «Todos»). */
export function rangoDeAnios(anios: readonly number[], hoy: Date = new Date()): { desde: string; hasta: string } {
  const lista = anios.length > 0 ? [...anios].sort((a, b) => a - b) : construirAniosDisponibles([], hoy).operativos;
  return {
    desde: `${lista[0]}-01-01`,
    hasta: `${lista[lista.length - 1]}-12-31`,
  };
}

/**
 * ¿El año elegido es archivo histórico? Se considera archivo todo ejercicio
 * cerrado anterior al año calendario actual; «todos» o un rango personalizado
 * (`""`) no lo son.
 */
export function esAnioArchivo(valorAnio: string, hoy: Date = new Date()): boolean {
  return /^\d{4}$/.test(valorAnio) && Number(valorAnio) < anioActual(hoy);
}
