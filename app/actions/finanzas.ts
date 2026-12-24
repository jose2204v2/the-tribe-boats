'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/utils/server';
import { createAdminClient } from '@/utils/supabase-admin';
import { obtenerContextoSesion } from '@/app/actions/sesion';
import {
  ERROR_PUESTO_SIN_PERMISO,
  contextoPuedeMutarFinanzas,
  tieneTipo,
  type ContextoSesion,
} from '@/utils/sesion';
import type { ResultadoAccion } from '@/utils/operacion';
import { CATEGORIAS_GASTO, TIPOS_PAGO_EMPLEADO } from '@/utils/finanzas';

/**
 * Finanzas corporativas del armador (THE TRIBE Bloque C, migracion `0037`):
 * gastos operativos (`gastos_empresa`) y pagos/nominas a trabajadores
 * (`pagos_empleados`).
 *
 * Acceso restringido a **Marc (armador de la empresa activa) y al admin de
 * plataforma**: la RLS de BD (`private.es_admin_plataforma()` o
 * `private.es_miembro(empresa_id)`) aisla por empresa, y aqui se exige ademas
 * `contextoPuedeMutarFinanzas` + empresa activa de tipo `armador` (o admin de
 * plataforma sobre su empresa activa). Capitan, marinero, azafata, comercial
 * y cualquier agencia quedan fuera.
 *
 * Cada alta/cambio se refleja en `movimientos_historial` (categoria `pago`,
 * armador = empresa activa) insertado con service role, porque esa tabla
 * solo concede SELECT a `authenticated`.
 */
const uuidSchema = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, 'Identificador invalido');
const fechaSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha debe tener formato YYYY-MM-DD');
const importeSchema = z.number().positive('El importe debe ser mayor que cero').max(10000000, 'Importe fuera de rango');
const textoCorto = (max: number) => z.string().trim().max(max);

// Los catálogos y tipos compartidos con la pantalla cliente viven en
// `@/utils/finanzas`: un módulo `'use server'` solo puede exportar funciones
// asíncronas y Next compilaba estas constantes como *server references*, lo que
// rompía `/dashboard/finanzas` al ejecutar `CATEGORIAS_GASTO.map(...)`
// (`Minified React error #441`). Ver Bloque 0059 en `CONTEXT.md`.

function zodMessage(error: z.ZodError): string {
  return error.issues.map((issue) => issue.message).join(' · ');
}
function redondear(importe: number): number {
  return Math.round(importe * 100) / 100;
}

/**
 * Guard financiero estricto de Finanzas (Bloque C): admin de plataforma, o
 * empresa activa de tipo `armador` cuyo puesto puede mutar finanzas
 * (`contextoPuedeMutarFinanzas`). Devuelve la empresa activa para operar.
 */
function contextoPuedeGestionarFinanzas(contexto: ContextoSesion | null): { permitido: true; empresaId: string } | { permitido: false; error: string } {
  if (!contexto) return { permitido: false, error: 'Sesión no válida.' };
  const empresa = contexto.empresaActiva;
  if (!empresa) return { permitido: false, error: 'Selecciona una empresa activa.' };
  if (contexto.esAdminPlataforma) return { permitido: true, empresaId: empresa.empresaId };
  if (!tieneTipo(empresa, 'armador') || !contextoPuedeMutarFinanzas(contexto)) {
    return { permitido: false, error: ERROR_PUESTO_SIN_PERMISO };
  }
  return { permitido: true, empresaId: empresa.empresaId };
}

/** Registra el movimiento en la linea de tiempo unificada (service role). */
async function registrarMovimientoFinanzas(params: { contexto: ContextoSesion; empresaId: string; titulo: string; detalle: string; importe: number }): Promise<void> {
  try {
    const admin = createAdminClient();
    await admin.from('movimientos_historial').insert({ armador_id: params.empresaId, categoria: 'pago', titulo: params.titulo, detalle: params.detalle, importe: params.importe, actor_nombre: params.contexto.nombre });
  } catch {
    // El historial es auxiliar: nunca debe tumbar la operacion financiera.
  }
}

/* ---------------------------------------------------------------------------
 * Gastos de empresa (`gastos_empresa`)
 * ------------------------------------------------------------------------- */
const gastoSchema = z.object({
  categoria: z.enum(CATEGORIAS_GASTO),
  concepto: textoCorto(200).min(2, 'Indica el concepto del gasto'),
  importe: importeSchema,
  fecha: fechaSchema,
  barcoId: uuidSchema.nullable().optional(),
  facturaUrl: textoCorto(1024).refine((valor) => valor === '' || /^https?:\/\//i.test(valor), 'La URL de la factura no es valida').optional(),
  notas: textoCorto(500).optional(),
});
export type CrearGastoInput = z.input<typeof gastoSchema>;
const eliminarGastoSchema = z.object({ gastoId: uuidSchema });
export type EliminarGastoInput = z.input<typeof eliminarGastoSchema>;

/** Registra un gasto operativo de la empresa armadora activa. */
export async function crearGastoEmpresa(input: CrearGastoInput): Promise<ResultadoAccion<{ gastoId: string }>> {
  const parsed = gastoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };
  const contexto = await obtenerContextoSesion();
  const guard = contextoPuedeGestionarFinanzas(contexto);
  if (!guard.permitido) return { ok: false, error: guard.error };
  const { categoria, concepto, importe, fecha, barcoId, facturaUrl, notas } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('gastos_empresa')
    .insert({
      empresa_id: guard.empresaId,
      barco_id: barcoId ?? null,
      categoria,
      concepto: concepto.trim(),
      importe: redondear(importe),
      fecha,
      factura_url: facturaUrl?.trim() ? facturaUrl.trim() : null,
      notas: notas?.trim() ? notas.trim() : null,
      creado_por: contexto!.usuarioId,
    })
    .select('id')
    .single();
  if (error) return { ok: false, error: error.message };
  await registrarMovimientoFinanzas({ contexto: contexto!, empresaId: guard.empresaId, titulo: `Gasto · ${concepto.trim()}`, detalle: `Categoria ${categoria}`, importe: -redondear(importe) });
  revalidatePath('/dashboard/finanzas');
  return { ok: true, data: { gastoId: data.id } };
}

/** Elimina un gasto de la empresa activa (RLS + empresaId). */
export async function eliminarGastoEmpresa(input: EliminarGastoInput): Promise<ResultadoAccion<{ gastoId: string }>> {
  const parsed = eliminarGastoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };
  const contexto = await obtenerContextoSesion();
  const guard = contextoPuedeGestionarFinanzas(contexto);
  if (!guard.permitido) return { ok: false, error: guard.error };
  const supabase = await createClient();
  const { gastoId } = parsed.data;
  const { data: gasto, error: gastoError } = await supabase.from('gastos_empresa').select('id, empresa_id, concepto, importe').eq('id', gastoId).maybeSingle();
  if (gastoError) return { ok: false, error: gastoError.message };
  if (!gasto) return { ok: false, error: 'Gasto no encontrado.' };
  if (gasto.empresa_id !== guard.empresaId) return { ok: false, error: 'Este gasto no pertenece a la empresa activa.' };
  const { error } = await supabase.from('gastos_empresa').delete().eq('id', gastoId).eq('empresa_id', guard.empresaId);
  if (error) return { ok: false, error: error.message };
  await registrarMovimientoFinanzas({ contexto: contexto!, empresaId: guard.empresaId, titulo: `Gasto eliminado · ${gasto.concepto}`, detalle: 'Registro retirado de Finanzas', importe: redondear(Number(gasto.importe ?? 0)) });
  revalidatePath('/dashboard/finanzas');
  return { ok: true, data: { gastoId } };
}

/* ---------------------------------------------------------------------------
 * Pagos a empleados (`pagos_empleados`)
 * ------------------------------------------------------------------------- */
const pagoEmpleadoSchema = z.object({
  empleadoId: uuidSchema,
  tipo: z.enum(TIPOS_PAGO_EMPLEADO),
  concepto: textoCorto(200).min(2, 'Indica el concepto del pago'),
  importe: importeSchema,
  fechaPago: fechaSchema,
  periodoDesde: fechaSchema.nullable().optional(),
  periodoHasta: fechaSchema.nullable().optional(),
  metodoPago: textoCorto(80).optional(),
  referenciaExterna: textoCorto(160).optional(),
  notas: textoCorto(500).optional(),
}).refine((valor) => !valor.periodoDesde || !valor.periodoHasta || valor.periodoDesde <= valor.periodoHasta, { message: 'El periodo hasta debe ser posterior al desde', path: ['periodoHasta'] });
export type CrearPagoEmpleadoInput = z.input<typeof pagoEmpleadoSchema>;
const pagoIdSchema = z.object({ pagoId: uuidSchema });
export type PagoEmpleadoIdInput = z.input<typeof pagoIdSchema>;

/** Registra un pago (pendiente) a un trabajador de la empresa activa. */
export async function crearPagoEmpleado(input: CrearPagoEmpleadoInput): Promise<ResultadoAccion<{ pagoId: string }>> {
  const parsed = pagoEmpleadoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };
  const contexto = await obtenerContextoSesion();
  const guard = contextoPuedeGestionarFinanzas(contexto);
  if (!guard.permitido) return { ok: false, error: guard.error };
  const datos = parsed.data;
  const supabase = await createClient();
  const { data: membresia } = await supabase.from('membresias').select('id').eq('empresa_id', guard.empresaId).eq('usuario_id', datos.empleadoId).eq('activo', true).maybeSingle();
  if (!membresia) return { ok: false, error: 'El trabajador no pertenece a la empresa activa.' };
  const { data, error } = await supabase.from('pagos_empleados').insert({
    empresa_id: guard.empresaId,
    empleado_id: datos.empleadoId,
    tipo: datos.tipo,
    concepto: datos.concepto.trim(),
    importe: redondear(datos.importe),
    periodo_desde: datos.periodoDesde ?? null,
    periodo_hasta: datos.periodoHasta ?? null,
    fecha_pago: datos.fechaPago,
    estado: 'pendiente',
    metodo_pago: datos.metodoPago?.trim() ? datos.metodoPago.trim() : null,
    referencia_externa: datos.referenciaExterna?.trim() ? datos.referenciaExterna.trim() : null,
    notas: datos.notas?.trim() ? datos.notas.trim() : null,
    creado_por: contexto!.usuarioId,
  }).select('id').single();
  if (error) return { ok: false, error: error.message };
  await registrarMovimientoFinanzas({ contexto: contexto!, empresaId: guard.empresaId, titulo: `Pago a empleado · ${datos.concepto.trim()}`, detalle: `Tipo ${datos.tipo} · pendiente`, importe: -redondear(datos.importe) });
  revalidatePath('/dashboard/finanzas');
  revalidatePath('/dashboard/trabajadores');
  return { ok: true, data: { pagoId: data.id } };
}

async function cargarPagoDeEmpresaActiva(supabase: Awaited<ReturnType<typeof createClient>>, pagoId: string, empresaId: string) {
  const { data, error } = await supabase.from('pagos_empleados').select('id, empresa_id, empleado_id, concepto, importe, estado').eq('id', pagoId).maybeSingle();
  if (error) return { ok: false as const, error: error.message };
  if (!data) return { ok: false as const, error: 'Pago no encontrado.' };
  if (data.empresa_id !== empresaId) return { ok: false as const, error: 'Este pago no pertenece a la empresa activa.' };
  return { ok: true as const, pago: data };
}

/** Marca un pago a empleado como `pagado` (idempotente si ya lo esta). */
export async function marcarPagoEmpleadoPagado(input: PagoEmpleadoIdInput): Promise<ResultadoAccion<{ pagoId: string; estado: 'pagado' }>> {
  const parsed = pagoIdSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };
  const contexto = await obtenerContextoSesion();
  const guard = contextoPuedeGestionarFinanzas(contexto);
  if (!guard.permitido) return { ok: false, error: guard.error };
  const supabase = await createClient();
  const cargado = await cargarPagoDeEmpresaActiva(supabase, parsed.data.pagoId, guard.empresaId);
  if (!cargado.ok) return { ok: false, error: cargado.error };
  if (cargado.pago.estado === 'pagado') return { ok: true, data: { pagoId: cargado.pago.id, estado: 'pagado' } };
  if (cargado.pago.estado === 'cancelado') return { ok: false, error: 'Este pago esta cancelado y no se puede marcar como pagado.' };
  const { error } = await supabase.from('pagos_empleados').update({ estado: 'pagado', actualizado_en: new Date().toISOString() }).eq('id', cargado.pago.id).eq('empresa_id', guard.empresaId).eq('estado', 'pendiente');
  if (error) return { ok: false, error: error.message };
  await registrarMovimientoFinanzas({ contexto: contexto!, empresaId: guard.empresaId, titulo: `Pago a empleado abonado · ${cargado.pago.concepto}`, detalle: 'Estado → pagado', importe: -redondear(Number(cargado.pago.importe ?? 0)) });
  revalidatePath('/dashboard/finanzas');
  revalidatePath('/dashboard/trabajadores');
  return { ok: true, data: { pagoId: cargado.pago.id, estado: 'pagado' } };
}

/** Cancela un pago a empleado pendiente (no se puede cancelar uno ya pagado). */
export async function cancelarPagoEmpleado(input: PagoEmpleadoIdInput): Promise<ResultadoAccion<{ pagoId: string; estado: 'cancelado' }>> {
  const parsed = pagoIdSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };
  const contexto = await obtenerContextoSesion();
  const guard = contextoPuedeGestionarFinanzas(contexto);
  if (!guard.permitido) return { ok: false, error: guard.error };
  const supabase = await createClient();
  const cargado = await cargarPagoDeEmpresaActiva(supabase, parsed.data.pagoId, guard.empresaId);
  if (!cargado.ok) return { ok: false, error: cargado.error };
  if (cargado.pago.estado === 'pagado') return { ok: false, error: 'Un pago ya abonado no se puede cancelar: eliminalo si fue un error.' };
  const { error } = await supabase.from('pagos_empleados').update({ estado: 'cancelado', actualizado_en: new Date().toISOString() }).eq('id', cargado.pago.id).eq('empresa_id', guard.empresaId);
  if (error) return { ok: false, error: error.message };
  revalidatePath('/dashboard/finanzas');
  revalidatePath('/dashboard/trabajadores');
  return { ok: true, data: { pagoId: cargado.pago.id, estado: 'cancelado' } };
}

/** Elimina un pago a empleado de la empresa activa. */
export async function eliminarPagoEmpleado(input: PagoEmpleadoIdInput): Promise<ResultadoAccion<{ pagoId: string }>> {
  const parsed = pagoIdSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };
  const contexto = await obtenerContextoSesion();
  const guard = contextoPuedeGestionarFinanzas(contexto);
  if (!guard.permitido) return { ok: false, error: guard.error };
  const supabase = await createClient();
  const cargado = await cargarPagoDeEmpresaActiva(supabase, parsed.data.pagoId, guard.empresaId);
  if (!cargado.ok) return { ok: false, error: cargado.error };
  const { error } = await supabase.from('pagos_empleados').delete().eq('id', cargado.pago.id).eq('empresa_id', guard.empresaId);
  if (error) return { ok: false, error: error.message };
  revalidatePath('/dashboard/finanzas');
  revalidatePath('/dashboard/trabajadores');
  return { ok: true, data: { pagoId: cargado.pago.id } };
}

