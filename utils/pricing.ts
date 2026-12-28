// utils/pricing.ts

export type Rate = {
  id: string;
  barco_id: string | null;
  temporada_id: string | null;
  duracion_horas: number;
  price: number;
  discount_pct: number | null;
  temporadas?: { name: string; start_date: string | null; end_date: string | null } | null;
};

// 1. Traducir texto a horas (duración). Acepta franjas configuradas por el
//    armador (`10:00-14:00 (Mañana 4h)`), el catálogo antiguo (`Full Day`) y
//    claves con la duración explícita (`Ibiza ciudad–Formentera 8h`).
export const getDurationFromTimeSlot = (timeSlot: string): number => {
  const horas = timeSlot.match(/(\d{2}):(\d{2})\s*[-–]\s*(\d{2}):(\d{2})/);
  if (horas) {
    const inicio = Number(horas[1]) * 60 + Number(horas[2]);
    const fin = Number(horas[3]) * 60 + Number(horas[4]);
    const minutos = fin - inicio;
    if (minutos > 0) return Math.round((minutos / 60) * 100) / 100;
  }

  const duracionExplicita = timeSlot.match(/(\d+(?:[.,]\d+)?)\s*h\b/i);
  if (duracionExplicita) return Number(duracionExplicita[1].replace(',', '.'));

  if (timeSlot.includes("Full Day")) return 7;
  return 3.5; // Compatibilidad con las franjas antiguas Morning/Afternoon/Sunset
};

// 2. Calcular el precio final con descuento
export const calculateFinalPrice = (basePrice: number, discountPct: number) => {
  return basePrice - (basePrice * (discountPct / 100));
};

/** Día y mes (`MM-DD`) de una fecha ISO (`YYYY-MM-DD` o `YYYY-MM-DDTHH:mm…`). */
const mesDia = (iso: string): string => iso.slice(5, 10);

// 3. ¿La fecha (`YYYY-MM-DD`, se ignora la hora) cae dentro de una temporada?
//    En `temporadas` solo existen dos rangos anuales que se repiten cada año:
//    Alta (01-06 → 30-09) y Baja (01-10 → 31-05, que cruza el cambio de año).
//    Por eso se compara día/mes y no el año guardado: así cualquier reserva de
//    2027 o posterior cotiza igual sin tocar la base de datos.
export const fechaEnTemporada = (
  dateStr: string,
  temporada: { start_date: string | null; end_date: string | null }
): boolean => {
  const fecha = dateStr.split('T')[0];
  const inicio = temporada.start_date?.split('T')[0] ?? '';
  const fin = temporada.end_date?.split('T')[0] ?? '';
  if (fecha.length < 10 || inicio.length < 10 || fin.length < 10) return false;

  const objetivo = mesDia(fecha);
  const desde = mesDia(inicio);
  const hasta = mesDia(fin);

  // Rango normal dentro del mismo año o rango que cruza el 31/12 → 01/01 (Baja).
  return desde <= hasta
    ? objetivo >= desde && objetivo <= hasta
    : objetivo >= desde || objetivo <= hasta;
};

// 4. Encontrar la tarifa exacta (Lógica robusta por strings)
export const findApplicableRate = (
  rates: Rate[], 
  boatId: string, 
  dateStr: string, 
  timeSlot: string
) => {
  if (!dateStr || !timeSlot || !boatId) return null;

  // Forzar formato YYYY-MM-DD cortando cualquier hora que venga de más
  const targetDate = dateStr.split('T')[0]; 
  const duration = getDurationFromTimeSlot(timeSlot);

  return rates.find(r => {
    // Comprobar barco y duración (forzando a número)
    if (r.barco_id !== boatId || Number(r.duracion_horas) !== duration) return false;

    if (!r.temporadas) return false;

    return fechaEnTemporada(targetDate, r.temporadas);
  });
};