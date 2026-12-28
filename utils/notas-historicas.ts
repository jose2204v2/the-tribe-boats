/**
 * Ficha legible de las notas de una reserva histórica (importador PDF 2023-2026).
 *
 * El importador guardó dos textos con formato `clave: valor · clave: valor`:
 *  - `reservas.notas_especiales` → coste barco/extra, depósito, saldo,
 *    IVA/combustible, plazas, bebidas, extras, contacto, avisos, ajuste…
 *  - `reservas.notas_migracion` → PDF origen, barco/franja/horario del PDF,
 *    agente, ocasión y avisos del revisor.
 *
 * Este helper los trocea, pone etiqueta legible a cada clave y sirve tanto para
 * la búsqueda del archivo histórico como para pintar la ficha completa en el
 * detalle de la reserva.
 */
export type CampoNota = { clave: string; etiqueta: string; valor: string };

const ETIQUETAS: Record<string, string> = {
  pdf: "Archivo PDF",
  "barco pdf": "Barco (PDF)",
  "franja pdf": "Franja (PDF)",
  "horario pdf": "Horario (PDF)",
  agente: "Agente",
  ocasion: "Ocasión",
  avisos: "Avisos",
  contacto: "Contacto",
  extras: "Extras",
  "coste extra": "Coste extra",
  "coste barco": "Coste barco",
  deposito: "Depósito",
  saldo: "Saldo",
  "iva/combustible": "IVA / combustible",
  plazas: "Plazas",
  bebidas: "Bebidas",
  "ajuste precio": "Ajuste de precio",
};

/** Etiqueta legible de una clave (`iva/combustible` → `IVA / combustible`). */
function etiquetaDeClave(clave: string): string {
  const conocida = ETIQUETAS[clave];
  if (conocida) return conocida;
  const texto = clave.replace(/[_-]+/g, " ").trim();
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/**
 * Trocea uno o varios textos `clave: valor · clave: valor` en campos con
 * etiqueta. Ignora segmentos vacíos o sin valor y no repite claves.
 */
export function parsearCamposNota(...textos: (string | null | undefined)[]): CampoNota[] {
  const campos: CampoNota[] = [];
  const vistos = new Set<string>();

  for (const texto of textos) {
    if (!texto) continue;
    for (const segmento of texto.split("·")) {
      const recorte = segmento.trim();
      if (!recorte) continue;
      const corte = recorte.indexOf(":");
      const clave = (corte === -1 ? recorte : recorte.slice(0, corte)).trim().toLowerCase();
      const valor = (corte === -1 ? "" : recorte.slice(corte + 1)).trim();
      if (!clave || !valor || vistos.has(clave)) continue;
      vistos.add(clave);
      campos.push({ clave, etiqueta: etiquetaDeClave(clave), valor });
    }
  }

  return campos;
}

/** Minúsculas y sin acentos, para comparar búsquedas con las notas del PDF. */
export function normalizarBusqueda(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}
