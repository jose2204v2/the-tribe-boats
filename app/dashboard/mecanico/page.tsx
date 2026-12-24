import { redirect } from 'next/navigation';
import { obtenerContextoSesionLectura } from '@/utils/sesion-servidor';
import { createAdminClient } from '@/utils/supabase-admin';
import { esMecanico, puedeVerMecanico, tieneTipo } from '@/utils/sesion';
import PanelMecanico, {
  type BarcoFlota,
  type HistorialMecanico,
  type IncidenciaFlotaVista,
} from './PanelMecanico';

export const dynamic = 'force-dynamic';

/**
 * Vista mecánico (Brief Técnico v1.0 §D): estado de la flota, incidencias
 * abiertas con sus fotos e historial mecánico por barco. Los datos se leen en
 * servidor con el cliente admin y se filtran por las empresas donde el usuario
 * es mecánico, armador o administrador de plataforma.
 */
export default async function MecanicoPage() {
  const contexto = await obtenerContextoSesionLectura();
  if (!contexto) redirect('/login');
  if (!puedeVerMecanico(contexto)) redirect('/dashboard');

  const empresaIds = contexto.esAdminPlataforma
    ? contexto.empresaActivaId
      ? [contexto.empresaActivaId]
      : null
    : contexto.membresias
        .filter(
          (m) =>
            m.activo &&
            (esMecanico(m.puesto) || contexto.rol === 'mecanico' || tieneTipo(m, 'armador'))
        )
        .map((m) => m.empresaId);

  if (empresaIds && empresaIds.length === 0) {
    return <PanelMecanico barcos={[]} incidencias={[]} historial={[]} />;
  }

  const admin = createAdminClient();

  let consultaBarcos = admin
    .from('barcos')
    .select('id, nombre, capacidad, estado_flota, estado_flota_notas, estado_flota_desde')
    .order('nombre', { ascending: true });
  if (empresaIds) consultaBarcos = consultaBarcos.in('empresa_id', empresaIds);

  const { data: barcosData } = await consultaBarcos;
  const barcos: BarcoFlota[] = (barcosData ?? []).map((b) => ({
    id: b.id,
    nombre: b.nombre,
    capacidad: b.capacidad,
    estado_flota: b.estado_flota ?? 'operativo',
    estado_flota_notas: b.estado_flota_notas ?? null,
    estado_flota_desde: b.estado_flota_desde ?? null,
  }));

  const idsBarcos = barcos.map((b) => b.id);
  if (idsBarcos.length === 0) {
    return <PanelMecanico barcos={[]} incidencias={[]} historial={[]} />;
  }

  const [{ data: incidenciasData }, { data: historialData }] = await Promise.all([
    admin
      .from('incidencias')
      .select('id, barco_id, tipo, description, media_urls, status, created_at, es_fuerza_mayor')
      .in('barco_id', idsBarcos)
      .in('status', ['abierta', 'en_revision'])
      .order('created_at', { ascending: false })
      .limit(100),
    admin
      .from('barco_historial_mecanico')
      .select('id, barco_id, tipo, titulo, detalle, media_urls, coste, creado_el')
      .in('barco_id', idsBarcos)
      .order('creado_el', { ascending: false })
      .limit(80),
  ]);

  const incidencias: IncidenciaFlotaVista[] = (incidenciasData ?? []).map((i) => ({
    id: i.id,
    barco_id: i.barco_id ?? '',
    tipo: i.tipo,
    descripcion: i.description ?? '',
    media_urls: normalizarUrls(i.media_urls),
    status: i.status ?? 'abierta',
    created_at: i.created_at ?? null,
    es_fuerza_mayor: Boolean(i.es_fuerza_mayor),
  }));

  const historial: HistorialMecanico[] = (historialData ?? []).map((h) => ({
    id: h.id,
    barco_id: h.barco_id,
    tipo: h.tipo,
    titulo: h.titulo,
    detalle: h.detalle ?? null,
    media_urls: normalizarUrls(h.media_urls),
    coste: h.coste === null ? null : Number(h.coste),
    creado_el: h.creado_el,
  }));

  return <PanelMecanico barcos={barcos} incidencias={incidencias} historial={historial} />;
}

/** `media_urls` llega como jsonb: lo normalizamos a lista de URLs. */
function normalizarUrls(valor: unknown): string[] {
  if (!valor) return [];
  const bruto = typeof valor === 'string' ? safeParse(valor) : valor;
  if (!Array.isArray(bruto)) return [];
  return bruto.filter((u): u is string => typeof u === 'string' && u.length > 0);
}

function safeParse(texto: string): unknown {
  try {
    return JSON.parse(texto);
  } catch {
    return [];
  }
}
