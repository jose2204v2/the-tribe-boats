import { createAdminClient } from '@/utils/supabase-admin';
import { autenticarApiKeyCanales, obtenerOcupaciones } from '@/utils/canales-externos';
import { limitar, obtenerIp } from '@/utils/rate-limit';
import { normalizarFichaExtendida } from '@/utils/ficha-barco';
import { calculateFinalPrice } from '@/utils/pricing';

/**
 * GET /api/canales/flota (THE TRIBE Bloque E, 0039; catálogo completo 0054).
 * Autenticado por API key de empresa (Bearer o x-api-key, SHA-256 en BD).
 * Devuelve la flota activa del armador con la ficha completa de cada barco para
 * que una web externa pueda renderizar su ficha de reserva sin acceso directo
 * a la base de datos: ficha técnica extendida, experiencias, tramos horarios
 * vigentes de 2027, tarifas con precio final, incluidos gratis, extras de pago
 * y disponibilidad (ocupados y TBC vigentes) en el rango `desde`..`hasta`.
 * Nunca expone `seguro_privado` ni datos de clientes: solo datos publicables.
 *
 * Query params opcionales: `desde` y `hasta` (AAAA-MM-DD) acotan la
 * disponibilidad; por defecto, de hoy a +30 días (máximo 366 días).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;
const DIAS_DISPONIBILIDAD_DEFECTO = 30;
const DIAS_DISPONIBILIDAD_MAX = 366;
const TEMPORADA_TRAMOS = 2027;

const json = (cuerpo: unknown, estado = 200) =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

/** `2027-05-16` + 30 → `2027-06-15` (sin depender de zonas horarias). */
function sumarDias(fecha: string, dias: number): string {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  const base = new Date(Date.UTC(anio, (mes ?? 1) - 1, dia ?? 1));
  base.setUTCDate(base.getUTCDate() + dias);
  return base.toISOString().slice(0, 10);
}

type ExperienciaPublica = { titulo: string; descripcion: string; imagen_url: string | null };

/** Normaliza `barcos.experiencias` (`[{ titulo, descripcion, imagen_url }]`). */
function normalizarExperiencias(valor: unknown): ExperienciaPublica[] {
  if (!Array.isArray(valor)) return [];
  return valor.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const registro = item as Record<string, unknown>;
    const titulo = typeof registro.titulo === 'string' ? registro.titulo.trim() : '';
    if (!titulo) return [];
    return [
      {
        titulo,
        descripcion: typeof registro.descripcion === 'string' ? registro.descripcion : '',
        imagen_url:
          typeof registro.imagen_url === 'string' && registro.imagen_url.trim()
            ? registro.imagen_url
            : null,
      },
    ];
  });
}

export async function GET(req: Request): Promise<Response> {
  const gate = limitar(`canales-flota:${obtenerIp(req.headers)}`, 120, 60_000);
  if (!gate.permitido) return json({ error: 'Demasiadas solicitudes. Inténtalo en unos minutos.' }, 429);

  const admin = createAdminClient();
  const auth = await autenticarApiKeyCanales(admin, req.headers);
  if (!auth) return json({ error: 'API key no válida o revocada.' }, 401);

  const url = new URL(req.url);
  const origen = `${url.protocol}//${url.host}`;
  const hoy = new Date().toISOString().slice(0, 10);
  const desde = (url.searchParams.get('desde') ?? '').trim() || hoy;
  const hasta =
    (url.searchParams.get('hasta') ?? '').trim() || sumarDias(desde, DIAS_DISPONIBILIDAD_DEFECTO);
  if (!FECHA_RE.test(desde) || !FECHA_RE.test(hasta)) {
    return json({ error: 'desde y hasta deben tener formato AAAA-MM-DD.' }, 400);
  }
  if (hasta < desde) return json({ error: 'hasta no puede ser anterior a desde.' }, 400);
  if (hasta > sumarDias(desde, DIAS_DISPONIBILIDAD_MAX)) {
    return json({ error: `El rango de disponibilidad no puede superar ${DIAS_DISPONIBILIDAD_MAX} días.` }, 400);
  }

  const [{ data: barcos }, { data: empresa }] = await Promise.all([
    admin
      .from('barcos')
      .select(
        'id, nombre, capacidad, precio_base, descripcion, imagenes, experiencias, ficha_extendida, modalidad_tarifa, ical_token, activo'
      )
      .eq('empresa_id', auth.empresaId)
      .eq('activo', true)
      .order('nombre', { ascending: true }),
    admin.from('empresas').select('id, nombre').eq('id', auth.empresaId).maybeSingle(),
  ]);

  const lista = barcos ?? [];
  const barcoIds = lista.map((b) => b.id);
  const ocupaciones = await obtenerOcupaciones(admin, auth.empresaId, barcoIds, { desde, hasta });

  const [incluidosRes, tarifasRes, extrasPagoRes, tramosRes] = await Promise.all([
    barcoIds.length > 0
      ? admin
          .from('barco_incluidos')
          .select('barco_id, extra_id, extras (id, name, description, price, es_gratuito)')
          .in('barco_id', barcoIds)
      : Promise.resolve({ data: [] as never[] }),
    barcoIds.length > 0
      ? admin
          .from('tarifas')
          .select('id, barco_id, duracion_horas, price, discount_pct, route, temporadas (name, start_date, end_date)')
          .in('barco_id', barcoIds)
          .order('duracion_horas', { ascending: true })
      : Promise.resolve({ data: [] as never[] }),
    admin
      .from('extras')
      .select('id, name, description, price, es_gratuito')
      .eq('empresa_proveedora_id', auth.empresaId)
      .eq('is_active', true)
      .eq('es_gratuito', false)
      .order('name', { ascending: true }),
    admin
      .from('temporada_tramos')
      .select('id, temporada, nombre, desde, hasta, orden, activo')
      .eq('temporada', TEMPORADA_TRAMOS)
      .eq('activo', true)
      .order('desde', { ascending: true }),
  ]);

  const incluidosPorBarco = new Map<string, unknown[]>();
  for (const fila of incluidosRes.data ?? []) {
    if (!fila.barco_id) continue;
    const listaBarco = incluidosPorBarco.get(fila.barco_id) ?? [];
    listaBarco.push(fila.extras);
    incluidosPorBarco.set(fila.barco_id, listaBarco);
  }
  const tarifasPorBarco = new Map<string, unknown[]>();
  for (const tarifa of tarifasRes.data ?? []) {
    if (!tarifa.barco_id) continue;
    const listaBarco = tarifasPorBarco.get(tarifa.barco_id) ?? [];
    const precio = Number(tarifa.price);
    const descuento = tarifa.discount_pct != null ? Number(tarifa.discount_pct) : null;
    listaBarco.push({
      id: tarifa.id,
      duracion_horas: Number(tarifa.duracion_horas),
      price: precio,
      discount_pct: descuento,
      precio_final: Math.round(calculateFinalPrice(precio, descuento ?? 0) * 100) / 100,
      route: tarifa.route,
      temporada: tarifa.temporadas,
    });
    tarifasPorBarco.set(tarifa.barco_id, listaBarco);
  }

  const extrasPago = (extrasPagoRes.data ?? []).map((extra) => ({
    id: extra.id,
    name: extra.name,
    description: extra.description,
    price: Number(extra.price ?? 0),
  }));

  // 0054: horarios por tramos de temporada vigentes (2027) con sus franjas.
  const tramosLista = tramosRes.data ?? [];
  const tramoIds = tramosLista.map((tramo) => tramo.id);
  const franjasTramo =
    tramoIds.length > 0
      ? ((
          await admin
            .from('temporada_tramos_franjas')
            .select('id, tramo_id, tipo, nombre, hora_inicio, hora_fin, nota, orden')
            .in('tramo_id', tramoIds)
            .order('orden', { ascending: true })
        ).data ?? [])
      : [];
  const tramos2027 = tramosLista.map((tramo) => ({
    id: tramo.id,
    nombre: tramo.nombre,
    desde: tramo.desde,
    hasta: tramo.hasta,
    orden: tramo.orden,
    franjas: franjasTramo
      .filter((franja) => franja.tramo_id === tramo.id)
      .map((franja) => ({
        id: franja.id,
        tipo: franja.tipo,
        nombre: franja.nombre,
        hora_inicio: String(franja.hora_inicio ?? '').slice(0, 5),
        hora_fin: String(franja.hora_fin ?? '').slice(0, 5),
        nota: franja.nota,
        orden: franja.orden,
      }))
      .sort(
        (a, b) =>
          a.tipo.localeCompare(b.tipo) ||
          a.orden - b.orden ||
          a.hora_inicio.localeCompare(b.hora_inicio)
      ),
  }));

  return json({
    empresa: empresa ? { id: empresa.id, nombre: empresa.nombre } : null,
    generado_en: new Date().toISOString(),
    rango: { desde, hasta },
    barcos: lista.map((barco) => {
      const imagenes = barco.imagenes ?? [];
      const icalUrl = barco.ical_token ? `${origen}/api/canales/ical/${barco.ical_token}.ics` : null;
      const ocupacionesBarco = ocupaciones.get(barco.id) ?? [];
      const incluidos = incluidosPorBarco.get(barco.id) ?? [];
      return {
        id: barco.id,
        nombre: barco.nombre,
        capacidad: barco.capacidad,
        precio_base: Number(barco.precio_base),
        descripcion: barco.descripcion,
        imagenes,
        // Alias heredado de la primera versión de la API (0039).
        fotos: imagenes,
        modalidad_tarifa: barco.modalidad_tarifa,
        ficha_extendida: normalizarFichaExtendida(barco.ficha_extendida),
        experiencias: normalizarExperiencias(barco.experiencias),
        tramos_2027: { temporada: TEMPORADA_TRAMOS, tramos: tramos2027 },
        tarifas: tarifasPorBarco.get(barco.id) ?? [],
        incluidos_gratis: incluidos,
        // Alias heredado de la primera versión de la API (0039).
        incluidos_gratuitos: incluidos,
        extras_pago: extrasPago,
        ical_url: icalUrl,
        disponibilidad: {
          desde,
          hasta,
          ocupados: ocupacionesBarco.filter((ocupacion) => ocupacion.tipo !== 'tbc'),
          tbc: ocupacionesBarco.filter((ocupacion) => ocupacion.tipo === 'tbc'),
          ical_url: icalUrl,
        },
        ocupaciones: ocupacionesBarco,
      };
    }),
  });
}
