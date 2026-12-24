'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/utils/server';
import { obtenerContextoSesion } from '@/app/actions/sesion';
import { tieneTipo } from '@/utils/sesion';
import type { ResultadoAccion } from '@/utils/operacion';
import { claveFranja, filaAFranja, type FranjaHoraria } from '@/utils/franjas';
import {
  franjasTramoAFranjas,
  montarTramos,
  tramoVigente,
  type TramoTemporada,
} from '@/utils/horarios-temporada';

/**
 * Franjas horarias configurables (v3 §4 #8 y §5.3).
 *
 * - El **armador** (o el admin de plataforma) gestiona las franjas de su
 *   empresa activa: listar, crear, editar y eliminar.
 * - Cualquier usuario autenticado consulta las franjas de un barco: el armador
 *   ve las suyas y la **agencia con acuerdo** ve las del armador (RLS de `0019`).
 *
 * La `clave` (`HH:MM-HH:MM (Nombre)`) es la que se guarda en
 * `disponibilidad.clave_franja` y la que usa el motor de TBC; por eso nunca se
 * recibe desde el cliente, se calcula aquí.
 */

const uuidSchema = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    'Identificador inválido'
  );

const HORA_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const camposFranja = z.object({
  nombre: z
    .string()
    .trim()
    .min(2, 'Pon un nombre a la franja (ej. Mañana 4h)')
    .max(60, 'El nombre es demasiado largo'),
  puerto: z.string().trim().max(80, 'El puerto es demasiado largo').optional(),
  horaInicio: z.string().regex(HORA_RE, 'La hora de inicio debe ser HH:MM'),
  horaFin: z.string().regex(HORA_RE, 'La hora de fin debe ser HH:MM'),
});

const horasOrdenadas = (datos: { horaInicio: string; horaFin: string }) =>
  datos.horaFin > datos.horaInicio;

const crearFranjaSchema = camposFranja.refine(horasOrdenadas, {
  message: 'La hora de fin debe ser posterior a la hora de inicio',
  path: ['horaFin'],
});

const actualizarFranjaSchema = camposFranja
  .extend({ franjaId: uuidSchema })
  .refine(horasOrdenadas, {
    message: 'La hora de fin debe ser posterior a la hora de inicio',
    path: ['horaFin'],
  });

const eliminarFranjaSchema = z.object({ franjaId: uuidSchema });
const consultarFranjasSchema = z.object({
  barcoId: uuidSchema,
  /** Fecha del servicio (`YYYY-MM-DD`): activa el horario del tramo de temporada. */
  fecha: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha debe ser YYYY-MM-DD')
    .optional(),
});

export type NuevaFranjaInput = {
  nombre: string;
  puerto?: string;
  horaInicio: string;
  horaFin: string;
};

export type EditarFranjaInput = NuevaFranjaInput & { franjaId: string };

function zodMessage(error: z.ZodError): string {
  return error.issues.map((issue) => issue.message).join(' · ');
}

/** Traduce los errores de Postgres a mensajes de negocio. */
function mensajeFranja(error: { code?: string; message: string }): string {
  if (error.code === '23505') return 'Ya tienes una franja con ese mismo horario y nombre.';
  if (error.code === '42501') return 'No tienes permiso para modificar las franjas de esta empresa.';
  return error.message;
}

/** Empresa activa del usuario, exigiendo que sea armador (o admin de plataforma). */
async function contextoArmador() {
  const contexto = await obtenerContextoSesion();
  if (!contexto) return { error: 'Sesión no válida.' } as const;

  const empresa = contexto.empresaActiva;
  if (!empresa) return { error: 'No tienes una empresa activa.' } as const;

  if (!tieneTipo(empresa, 'armador') && !contexto.esAdminPlataforma) {
    return { error: 'Solo el armador puede gestionar sus franjas de salida.' } as const;
  }

  return { contexto, empresa } as const;
}

function revalidarFranjas(): void {
  revalidatePath('/dashboard/config');
  revalidatePath('/dashboard/calendar');
  revalidatePath('/dashboard/proposals');
  revalidatePath('/dashboard/rates');
}

/** Lista las franjas propias de la empresa activa del armador. */
export async function listarMisFranjas(): Promise<ResultadoAccion<FranjaHoraria[]>> {
  const sesion = await contextoArmador();
  if ('error' in sesion) return { ok: false, error: sesion.error ?? 'Sesión no válida.' };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('franjas_horarias')
    .select('id, empresa_id, puerto, nombre, clave, hora_inicio, hora_fin')
    .eq('empresa_id', sesion.empresa.empresaId)
    .order('hora_inicio', { ascending: true });

  if (error) return { ok: false, error: error.message };

  return { ok: true, data: (data ?? []).map(filaAFranja) };
}

/** Catálogo de franjas de plataforma (`empresa_id IS NULL`), solo lectura. */
export async function listarFranjasCatalogo(): Promise<ResultadoAccion<FranjaHoraria[]>> {
  const contexto = await obtenerContextoSesion();
  if (!contexto) return { ok: false, error: 'Sesión no válida.' };

  const supabase = await createClient();

  // 0049 · Con tramos de temporada activos (2027: 5 tramos de 5 franjas cada uno)
  // el catálogo general de 6 franjas queda obsoleto y se deja de mostrar en
  // Configuración y Tarifas. Sigue siendo el respaldo de
  // `consultarFranjasDisponibles` cuando la fecha cae fuera de todo tramo.
  const { count: tramosActivos } = await supabase
    .from('temporada_tramos')
    .select('id', { count: 'exact', head: true })
    .eq('activo', true);

  if ((tramosActivos ?? 0) > 0) return { ok: true, data: [] };

  const { data, error } = await supabase
    .from('franjas_horarias')
    .select('id, empresa_id, puerto, nombre, clave, hora_inicio, hora_fin')
    .is('empresa_id', null)
    .order('hora_inicio', { ascending: true });

  if (error) return { ok: false, error: error.message };

  return { ok: true, data: (data ?? []).map(filaAFranja) };
}

/** Crea una franja propia del armador activo. */
export async function crearFranja(
  input: NuevaFranjaInput
): Promise<ResultadoAccion<{ franjaId: string }>> {
  const parsed = crearFranjaSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };

  const sesion = await contextoArmador();
  if ('error' in sesion) return { ok: false, error: sesion.error ?? 'Sesión no válida.' };

  const supabase = await createClient();
  const { nombre, puerto, horaInicio, horaFin } = parsed.data;

  const { data, error } = await supabase
    .from('franjas_horarias')
    .insert({
      empresa_id: sesion.empresa.empresaId,
      puerto: puerto && puerto !== '' ? puerto : null,
      nombre,
      clave: claveFranja(nombre, horaInicio, horaFin),
      hora_inicio: horaInicio,
      hora_fin: horaFin,
    })
    .select('id')
    .single();

  if (error) return { ok: false, error: mensajeFranja(error) };
  if (!data) return { ok: false, error: 'La base de datos no devolvió la franja.' };

  revalidarFranjas();

  return { ok: true, data: { franjaId: data.id } };
}

/** Edita una franja propia (nombre, puerto u horas). */
export async function actualizarFranja(
  input: EditarFranjaInput
): Promise<ResultadoAccion<{ franjaId: string }>> {
  const parsed = actualizarFranjaSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };

  const sesion = await contextoArmador();
  if ('error' in sesion) return { ok: false, error: sesion.error ?? 'Sesión no válida.' };

  const supabase = await createClient();
  const { franjaId, nombre, puerto, horaInicio, horaFin } = parsed.data;

  const { data: existente, error: lecturaError } = await supabase
    .from('franjas_horarias')
    .select('id, empresa_id')
    .eq('id', franjaId)
    .maybeSingle();

  if (lecturaError) return { ok: false, error: lecturaError.message };
  if (!existente) return { ok: false, error: 'Esa franja ya no existe.' };
  if (existente.empresa_id !== sesion.empresa.empresaId) {
    return { ok: false, error: 'Solo puedes editar las franjas de tu empresa activa.' };
  }

  const { error } = await supabase
    .from('franjas_horarias')
    .update({
      nombre,
      puerto: puerto && puerto !== '' ? puerto : null,
      clave: claveFranja(nombre, horaInicio, horaFin),
      hora_inicio: horaInicio,
      hora_fin: horaFin,
      updated_at: new Date().toISOString(),
    })
    .eq('id', franjaId)
    .eq('empresa_id', sesion.empresa.empresaId);

  if (error) return { ok: false, error: mensajeFranja(error) };

  revalidarFranjas();

  return { ok: true, data: { franjaId } };
}

/** Elimina una franja propia del armador activo. */
export async function eliminarFranja(
  input: z.input<typeof eliminarFranjaSchema>
): Promise<ResultadoAccion<{ franjaId: string }>> {
  const parsed = eliminarFranjaSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };

  const sesion = await contextoArmador();
  if ('error' in sesion) return { ok: false, error: sesion.error ?? 'Sesión no válida.' };

  const supabase = await createClient();
  const { franjaId } = parsed.data;

  const { data, error } = await supabase
    .from('franjas_horarias')
    .delete()
    .eq('id', franjaId)
    .eq('empresa_id', sesion.empresa.empresaId)
    .select('id');

  if (error) return { ok: false, error: mensajeFranja(error) };
  if (!data || data.length === 0) return { ok: false, error: 'Esa franja ya no existe.' };

  revalidarFranjas();

  return { ok: true, data: { franjaId } };
}

/**
 * Franjas disponibles para un barco: si la fecha cae dentro de un tramo de
 * temporada activo (2027, `temporada_tramos` / `temporada_tramos_franjas`) se
 * devuelven las franjas oficiales de ese tramo; si no, las del armador dueño
 * del barco (`barcos.empresa_id`) más el catálogo de plataforma. Bajo RLS el
 * armador ve las suyas y la agencia con acuerdo ve las del armador (migración
 * `0019`); para un barco sin acceso devuelve error.
 */
export async function consultarFranjasDisponibles(
  input: z.input<typeof consultarFranjasSchema>
): Promise<ResultadoAccion<FranjaHoraria[]>> {
  const parsed = consultarFranjasSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };

  const contexto = await obtenerContextoSesion();
  if (!contexto) return { ok: false, error: 'Sesión no válida.' };

  const supabase = await createClient();
  const { barcoId, fecha } = parsed.data;

  const { data: barco, error: barcoError } = await supabase
    .from('barcos')
    .select('id, empresa_id')
    .eq('id', barcoId)
    .maybeSingle();

  if (barcoError) return { ok: false, error: barcoError.message };
  if (!barco?.empresa_id) return { ok: false, error: 'No tienes acceso a ese barco.' };

  const { data, error } = await supabase
    .from('franjas_horarias')
    .select('id, empresa_id, puerto, nombre, clave, hora_inicio, hora_fin')
    .or(`empresa_id.eq.${barco.empresa_id},empresa_id.is.null`)
    .order('hora_inicio', { ascending: true });

  if (error) return { ok: false, error: error.message };

  const filas = (data ?? []).map(filaAFranja);
  const propias = filas.filter((franja) => franja.empresaId === barco.empresa_id);
  const catalogo = filas.filter((franja) => franja.empresaId === null);

  // 0043/0049 · Si la fecha cae dentro de un tramo de temporada activo con
  // franjas (2027), el horario oficial del tramo manda sobre las franjas
  // propias del armador y sobre el catálogo general de 6 franjas; así el alta
  // manual, las propuestas y el calendario usan las mismas claves. Sin tramo
  // vigente se devuelven las propias del barco más el catálogo de plataforma.
  if (fecha) {
    const tramos = await listarTramosTemporada({ temporada: Number(fecha.slice(0, 4)) });
    if (tramos.ok) {
      const vigente = tramoVigente(tramos.data, fecha);
      if (vigente && vigente.franjas.length > 0) {
        return { ok: true, data: franjasTramoAFranjas(vigente) };
      }
    }
  }

  return { ok: true, data: [...propias, ...catalogo] };
}

/* ------------------------------------------------------------------------- *
 * Horarios por tramos de temporada (`0043`): `temporada_tramos` +
 * `temporada_tramos_franjas`. Lectura abierta a cualquier usuario con sesión y
 * escritura reservada al admin de plataforma (RLS `private.es_admin_plataforma()`).
 * ------------------------------------------------------------------------- */

const campoTramo = z.object({
  temporada: z.number().int().min(2020).max(2100),
  nombre: z
    .string()
    .trim()
    .min(2, 'Pon un nombre al tramo (ej. Temporada alta)')
    .max(80, 'El nombre del tramo es demasiado largo'),
  desde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha de inicio debe ser YYYY-MM-DD'),
  hasta: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha de fin debe ser YYYY-MM-DD'),
  orden: z.number().int().min(0).max(999).default(0),
  activo: z.boolean().default(true),
});

const guardarTramoSchema = campoTramo
  .extend({ tramoId: uuidSchema.optional() })
  .refine((datos) => datos.hasta >= datos.desde, {
    message: 'La fecha de fin debe ser igual o posterior a la de inicio',
    path: ['hasta'],
  });

const eliminarTramoSchema = z.object({ tramoId: uuidSchema });

const campoTramoFranja = z.object({
  nombre: z
    .string()
    .trim()
    .min(2, 'Pon un nombre a la franja (ej. Mañana)')
    .max(60, 'El nombre de la franja es demasiado largo'),
  tipo: z.enum(['half', 'full']),
  horaInicio: z.string().regex(HORA_RE, 'La hora de inicio debe ser HH:MM'),
  horaFin: z.string().regex(HORA_RE, 'La hora de fin debe ser HH:MM'),
  nota: z.string().trim().max(40, 'La nota es demasiado larga').optional(),
  orden: z.number().int().min(0).max(99).default(0),
});

const guardarFranjaTramoSchema = campoTramoFranja
  .extend({ franjaId: uuidSchema.optional(), tramoId: uuidSchema })
  .refine(horasOrdenadas, {
    message: 'La hora de fin debe ser posterior a la hora de inicio',
    path: ['horaFin'],
  });

const eliminarFranjaTramoSchema = z.object({ franjaId: uuidSchema });

export type GuardarTramoInput = z.input<typeof guardarTramoSchema>;
export type GuardarFranjaTramoInput = z.input<typeof guardarFranjaTramoSchema>;

function mensajeTramo(error: { code?: string; message: string }): string {
  if (error.code === '23505') return 'Ya hay un tramo que empieza ese mismo día en esa temporada.';
  if (error.code === '42501') return 'Solo el admin de plataforma puede editar los horarios de temporada.';
  return error.message;
}

/** Temporada por defecto del editor: la próxima (2026 → 2027). */
function temporadaPorDefecto(): number {
  return new Date().getFullYear() + 1;
}

/** Sesión ya resuelta (nunca `null` dentro de las acciones de tramos). */
type SesionActual = NonNullable<Awaited<ReturnType<typeof obtenerContextoSesion>>>;

type ContextoAdminPlataforma =
  | { ok: true; contexto: SesionActual }
  | { ok: false; error: string };

/** Admin de plataforma (único rol que edita los horarios de temporada). */
async function contextoAdminPlataforma(): Promise<ContextoAdminPlataforma> {
  const contexto = await obtenerContextoSesion();
  if (!contexto) return { ok: false, error: 'Sesión no válida.' };
  if (!contexto.esAdminPlataforma) {
    return { ok: false, error: 'Solo el admin de plataforma puede editar los horarios de temporada.' };
  }
  return { ok: true, contexto };
}

/**
 * Tramos de una temporada con sus franjas (`half` / `full`). Sin `temporada`
 * devuelve la próxima temporada natural (hoy: 2027).
 */
export async function listarTramosTemporada(
  input: { temporada?: number } = {}
): Promise<ResultadoAccion<TramoTemporada[]>> {
  const contexto = await obtenerContextoSesion();
  if (!contexto) return { ok: false, error: 'Sesión no válida.' };

  const temporada =
    input && Number.isInteger(input.temporada) ? Number(input.temporada) : temporadaPorDefecto();

  const supabase = await createClient();
  const { data: tramos, error: tramosError } = await supabase
    .from('temporada_tramos')
    .select('id, temporada, nombre, desde, hasta, orden, activo')
    .eq('temporada', temporada)
    .order('desde', { ascending: true });

  if (tramosError) return { ok: false, error: tramosError.message };

  const ids = (tramos ?? []).map((tramo) => tramo.id);
  if (ids.length === 0) return { ok: true, data: [] };

  const { data: franjas, error: franjasError } = await supabase
    .from('temporada_tramos_franjas')
    .select('id, tramo_id, tipo, nombre, hora_inicio, hora_fin, nota, orden')
    .in('tramo_id', ids)
    .order('orden', { ascending: true });

  if (franjasError) return { ok: false, error: franjasError.message };

  return { ok: true, data: montarTramos(tramos ?? [], franjas ?? []) };
}

/** Crea o actualiza un tramo de temporada (solo admin de plataforma). */
export async function guardarTramo(
  input: GuardarTramoInput
): Promise<ResultadoAccion<{ tramoId: string }>> {
  const parsed = guardarTramoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };

  const admin = await contextoAdminPlataforma();
  if (!admin.ok) return { ok: false, error: admin.error };

  const supabase = await createClient();
  const { tramoId, temporada, nombre, desde, hasta, orden, activo } = parsed.data;
  const cambios = {
    temporada,
    nombre,
    desde,
    hasta,
    orden,
    activo,
    updated_at: new Date().toISOString(),
  };

  if (tramoId) {
    const { data, error } = await supabase
      .from('temporada_tramos')
      .update(cambios)
      .eq('id', tramoId)
      .select('id')
      .maybeSingle();

    if (error) return { ok: false, error: mensajeTramo(error) };
    if (!data) return { ok: false, error: 'Ese tramo ya no existe.' };

    revalidarFranjas();
    return { ok: true, data: { tramoId: data.id } };
  }

  const { data, error } = await supabase
    .from('temporada_tramos')
    .insert(cambios)
    .select('id')
    .single();

  if (error) return { ok: false, error: mensajeTramo(error) };
  if (!data) return { ok: false, error: 'La base de datos no devolvió el tramo.' };

  revalidarFranjas();
  return { ok: true, data: { tramoId: data.id } };
}

/** Elimina un tramo y, en cascada, sus franjas. */
export async function eliminarTramo(
  input: z.input<typeof eliminarTramoSchema>
): Promise<ResultadoAccion<{ tramoId: string }>> {
  const parsed = eliminarTramoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };

  const admin = await contextoAdminPlataforma();
  if (!admin.ok) return { ok: false, error: admin.error };

  const supabase = await createClient();
  const { tramoId } = parsed.data;
  const { data, error } = await supabase
    .from('temporada_tramos')
    .delete()
    .eq('id', tramoId)
    .select('id');

  if (error) return { ok: false, error: mensajeTramo(error) };
  if (!data || data.length === 0) return { ok: false, error: 'Ese tramo ya no existe.' };

  revalidarFranjas();
  return { ok: true, data: { tramoId } };
}

/** Crea o actualiza una franja (`half` / `full`) de un tramo de temporada. */
export async function guardarFranjaTramo(
  input: GuardarFranjaTramoInput
): Promise<ResultadoAccion<{ franjaId: string }>> {
  const parsed = guardarFranjaTramoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };

  const admin = await contextoAdminPlataforma();
  if (!admin.ok) return { ok: false, error: admin.error };

  const supabase = await createClient();
  const { franjaId, tramoId, nombre, tipo, horaInicio, horaFin, nota, orden } = parsed.data;

  const { data: tramo, error: tramoError } = await supabase
    .from('temporada_tramos')
    .select('id')
    .eq('id', tramoId)
    .maybeSingle();

  if (tramoError) return { ok: false, error: tramoError.message };
  if (!tramo) return { ok: false, error: 'Ese tramo ya no existe.' };

  const cambios = {
    tramo_id: tramoId,
    tipo,
    nombre,
    hora_inicio: horaInicio,
    hora_fin: horaFin,
    nota: nota && nota !== '' ? nota : null,
    orden,
    updated_at: new Date().toISOString(),
  };

  if (franjaId) {
    const { data, error } = await supabase
      .from('temporada_tramos_franjas')
      .update(cambios)
      .eq('id', franjaId)
      .select('id')
      .maybeSingle();

    if (error) return { ok: false, error: mensajeTramo(error) };
    if (!data) return { ok: false, error: 'Esa franja ya no existe.' };

    revalidarFranjas();
    return { ok: true, data: { franjaId: data.id } };
  }

  const { data, error } = await supabase
    .from('temporada_tramos_franjas')
    .insert(cambios)
    .select('id')
    .single();

  if (error) return { ok: false, error: mensajeTramo(error) };
  if (!data) return { ok: false, error: 'La base de datos no devolvió la franja.' };

  revalidarFranjas();
  return { ok: true, data: { franjaId: data.id } };
}

/** Elimina una franja de un tramo de temporada. */
export async function eliminarFranjaTramo(
  input: z.input<typeof eliminarFranjaTramoSchema>
): Promise<ResultadoAccion<{ franjaId: string }>> {
  const parsed = eliminarFranjaTramoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };

  const admin = await contextoAdminPlataforma();
  if (!admin.ok) return { ok: false, error: admin.error };

  const supabase = await createClient();
  const { franjaId } = parsed.data;
  const { data, error } = await supabase
    .from('temporada_tramos_franjas')
    .delete()
    .eq('id', franjaId)
    .select('id');

  if (error) return { ok: false, error: mensajeTramo(error) };
  if (!data || data.length === 0) return { ok: false, error: 'Esa franja ya no existe.' };

  revalidarFranjas();
  return { ok: true, data: { franjaId } };
}



