/**
 * Agente / responsable comercial de un cliente, propuesta o reserva.
 *
 * No hay columna `agente` en la base: el responsable se deduce por capas, de lo
 * más específico a lo más general:
 *
 *  1. `notas` — campo `agente` de las notas de las reservas históricas
 *     (`notas_especiales` / `notas_migracion`, formato `clave: valor · …`).
 *     Es el comercial real que llevó la operación («THEO», «REQUEST IBIZA»…).
 *  2. `agencia` — `propuestas.agencia_id` o `clientes.agencia_propietaria_id`
 *     cuando apunta a una **agencia colaboradora** (ajena a mis empresas).
 *  3. `directo` — cartera propia, sin agente externo anotado.
 *
 * Las empresas propias (`empresasPropias`) no se pintan como agente: repetir el
 * propio nombre en cada fila no aporta (el origen ya lo resuelve
 * `OrigenFlotaBadge`).
 */
import { parsearCamposNota } from "@/utils/notas-historicas";

export type OrigenAgente = "notas" | "agencia" | "directo";

export type AgenteResuelto = {
  origen: OrigenAgente;
  /**
   * Nombre visible. `null` cuando es cartera directa (`directo`) o cuando la
   * RLS de `empresas` no ha devuelto el nombre de la agencia.
   */
  nombre: string | null;
};

/** Valores que el importador dejó como relleno y no son un agente real. */
const SIN_AGENTE = new Set([
  "n/a",
  "n.a.",
  "na",
  "ninguno",
  "ninguna",
  "sin agente",
  "-",
  "--",
  "—",
  "?",
]);

/** Limpia el texto de un agente; `null` si está vacío o es un relleno. */
export function limpiarNombreAgente(valor: string | null | undefined): string | null {
  if (!valor) return null;
  const texto = valor.replace(/\s+/g, " ").trim();
  if (!texto) return null;
  return SIN_AGENTE.has(texto.toLowerCase()) ? null : texto;
}

/** Campo `agente` de las notas de una reserva histórica. */
export function agenteDeNotas(...notas: (string | null | undefined)[]): AgenteResuelto | null {
  const campo = parsearCamposNota(...notas).find((fila) => fila.clave === "agente");
  const nombre = limpiarNombreAgente(campo?.valor);
  return nombre ? { origen: "notas", nombre } : null;
}

export type FuentesAgente = {
  /** `propuestas.agencia_id` (propuesta o reserva con `propuestas(agencia_id)`). */
  agenciaPropuestaId?: string | null;
  /** `clientes.agencia_propietaria_id`. */
  agenciaClienteId?: string | null;
  /** Textos de notas de la reserva (`notas_especiales`, `notas_migracion`). */
  notas?: (string | null | undefined)[];
  /** Ids de mis empresas: nunca se muestran como agente. */
  empresasPropias?: string[];
  /** Mapa `id → nombre` de `empresas` (RLS mediante). */
  nombresEmpresas?: Record<string, string>;
};

/** Resuelve el agente visible de un registro. Nunca devuelve `null`. */
export function resolverAgente({
  agenciaPropuestaId,
  agenciaClienteId,
  notas = [],
  empresasPropias = [],
  nombresEmpresas = {},
}: FuentesAgente): AgenteResuelto {
  const deNotas = agenteDeNotas(...notas);
  if (deNotas) return deNotas;

  for (const agenciaId of [agenciaPropuestaId, agenciaClienteId]) {
    if (!agenciaId || empresasPropias.includes(agenciaId)) continue;
    return { origen: "agencia", nombre: nombresEmpresas[agenciaId] ?? null };
  }

  return { origen: "directo", nombre: null };
}
