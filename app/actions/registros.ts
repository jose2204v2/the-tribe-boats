'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/utils/server';
import type { Json } from '@/utils/database.types';
import { obtenerContextoSesion } from '@/app/actions/sesion';
import { tieneTipo } from '@/utils/sesion';
import { esTelefonoInternacionalValido, limpiarTelefono } from '@/utils/telefonos';
import { PROVENIENCIAS_VALORES, type Proveniencia } from '@/utils/proveniencia';
import type { ResultadoAccion } from '@/utils/operacion';

/**
 * Altas del dashboard con la **empresa activa explícita** (v3 §3.1 y §6.4 #13).
 *
 * Hasta ahora los INSERT de `barcos`, `clientes`, `leads` y `propuestas` se
 * hacían desde el navegador y los defaults de BD (`private.mi_empresa_principal()`)
 * resolvían el tenant, así que el selector multiempresa no mandaba al crear.
 * Estas Server Actions resuelven el contexto en servidor y escriben la columna de
 * tenant (`empresa_id`, `agencia_propietaria_id`, `agencia_id`) con la empresa
 * activa de la cookie. El RLS sigue siendo la última barrera: se usa el cliente
 * de servidor con cookies, nunca la service role.
 *
 * Los administradores de plataforma sin empresa activa conservan el
 * comportamiento anterior (default de BD).
 */

const uuidSchema = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    'Identificador inválido'
  );

const fechaSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha debe tener formato YYYY-MM-DD');

const emailOpcional = z
  .string()
  .trim()
  .max(160, 'El email es demasiado largo')
  .refine(
    (valor) => valor === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor),
    'El email no tiene un formato válido'
  );

/**
 * Teléfono internacional opcional (Fase 4): vacío o `+<prefijo><dígitos>` con
 * 7–20 caracteres. Lo usan clientes y leads del CRM; la captación pública
 * (`/inquire/[agenciaId]`) usa el mismo criterio con el campo obligatorio.
 */
const telefonoOpcional = z
  .string()
  .trim()
  .max(40, 'El teléfono es demasiado largo')
  .refine(
    (valor) => valor === '' || esTelefonoInternacionalValido(valor),
    'Escribe el teléfono con prefijo internacional (7 a 20 caracteres, p. ej. +34 600 000 000)'
  )
  .optional()
  .default('');

/**
 * Proveniencia («¿cómo nos conociste?»), su detalle libre y el referido
 * (Bloque 3 de la Fase 7). Compartidos por el CRM y la conversión de leads.
 */
const provenienciaOpcional = z
  .string()
  .trim()
  .max(60, 'La proveniencia es demasiado larga')
  .refine(
    (valor) => valor === '' || PROVENIENCIAS_VALORES.includes(valor as Proveniencia),
    'Elige una proveniencia válida'
  )
  .optional()
  .default('');

const provenienciaDetalleOpcional = z
  .string()
  .trim()
  .max(180, 'El detalle de la proveniencia es demasiado largo')
  .optional()
  .default('');

const referidoPorOpcional = z
  .string()
  .trim()
  .max(120, 'El nombre de quien refiere es demasiado largo')
  .optional()
  .default('');

const barcoSchema = z.object({
  nombre: z.string().trim().min(2, 'El nombre del barco es obligatorio').max(120),
  capacidad: z.number().int().min(1, 'La capacidad debe ser mayor que 0').max(500),
  precioBase: z.number().min(0, 'El precio no puede ser negativo').max(1_000_000),
  activo: z.boolean(),
  // Modalidad de tarifa visible al cliente en la propuesta (0031): por defecto
  // «pendiente de confirmar» (sin aviso) hasta que el armador la clasifique.
  modalidadTarifa: z
    .enum(['todo_incluido', 'solo_barco', 'pendiente_confirmar'])
    .default('pendiente_confirmar'),
});

const clienteSchema = z.object({
  nombre: z.string().trim().min(1, 'El nombre es obligatorio').max(120),
  apellidos: z.string().trim().min(1, 'Los apellidos son obligatorios').max(160),
  email: emailOpcional,
  telefono: telefonoOpcional,
  // Solo se marca a `true` cuando el origen es un formulario con consentimiento
  // explícito (p. ej. la captación pública `/inquire/[agenciaId]`).
  consentimientoRgpd: z.boolean().default(false),
  proveniencia: provenienciaOpcional,
  provenienciaDetalle: provenienciaDetalleOpcional,
  referidoPor: referidoPorOpcional,
});

const leadSchema = z.object({
  nombre: z.string().trim().min(1, 'El nombre es obligatorio').max(120),
  apellidos: z.string().trim().max(160).default(''),
  email: emailOpcional.default(''),
  telefono: telefonoOpcional,
  origen: z.string().trim().max(60).default('manual'),
  presupuesto: z.number().min(0).max(10_000_000).nullable().default(null),
  personas: z.string().trim().max(40).default(''),
  fecha: z.union([fechaSchema, z.literal('')]).nullable().default(null),
  duracion: z.string().trim().max(60).default(''),
  proveniencia: provenienciaOpcional,
  provenienciaDetalle: provenienciaDetalleOpcional,
  referidoPor: referidoPorOpcional,
});

const propuestaSchema = z.object({
  clienteId: uuidSchema,
  barcoId: uuidSchema,
  fecha: fechaSchema,
  claveFranja: z.string().trim().min(1, 'La franja es obligatoria').max(120),
  precio: z.number().min(0, 'El precio no puede ser negativo').max(1_000_000),
  // Margen comercial de la agencia sobre la tarifa del armador: `precio` es el
  // precio base del barco y el total es `precio + margenAgencia` (v3 §5.2 paso 2).
  margenAgencia: z.number().min(0, 'El margen no puede ser negativo').max(1_000_000).default(0),
  // 0053: multimoneda EUR/USD/GBP. Se guarda en mayúsculas; Stripe la recibe en
  // minúsculas al crear el PaymentIntent.
  moneda: z.enum(['EUR', 'USD', 'GBP']).default('EUR'),
});

export type NuevoBarcoInput = z.input<typeof barcoSchema>;
export type NuevoClienteInput = z.input<typeof clienteSchema>;
export type NuevoLeadInput = z.input<typeof leadSchema>;
export type NuevaPropuestaInput = z.input<typeof propuestaSchema>;

function zodMessage(error: z.ZodError): string {
  return error.issues.map((issue) => issue.message).join(' · ');
}

/** Texto vacío → `NULL` (evita filas con `''` en columnas opcionales). */
const textoONull = (valor: string) => {
  const limpio = valor.trim();
  return limpio === '' ? null : limpio;
};

/** Alta de barco en la **empresa armadora activa**. */
export async function crearBarco(
  input: NuevoBarcoInput
): Promise<ResultadoAccion<{ barcoId: string }>> {
  const parsed = barcoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };

  const contexto = await obtenerContextoSesion();
  if (!contexto) return { ok: false, error: 'Sesión no válida.' };

  const empresa = contexto.empresaActiva;
  if (!empresa && !contexto.esAdminPlataforma) {
    return {
      ok: false,
      error: 'No hay empresa activa: selecciona una empresa antes de crear el barco.',
    };
  }
  if (empresa && !contexto.esAdminPlataforma && !tieneTipo(empresa, 'armador')) {
    return { ok: false, error: 'Solo una empresa armadora puede dar de alta barcos.' };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('barcos')
    .insert({
      ...(empresa ? { empresa_id: empresa.empresaId } : {}),
      nombre: parsed.data.nombre,
      capacidad: parsed.data.capacidad,
      precio_base: parsed.data.precioBase,
      activo: parsed.data.activo,
      modalidad_tarifa: parsed.data.modalidadTarifa,
    })
    .select('id')
    .single();

  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: 'La base de datos no devolvió el barco creado.' };

  revalidatePath('/dashboard/boats');
  return { ok: true, data: { barcoId: data.id } };
}

/** Alta de cliente en la **agencia activa** (`agencia_propietaria_id`, v3 §7). */
export async function crearCliente(
  input: NuevoClienteInput
): Promise<ResultadoAccion<{ clienteId: string }>> {
  const parsed = clienteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };

  const contexto = await obtenerContextoSesion();
  if (!contexto) return { ok: false, error: 'Sesión no válida.' };

  const empresa = contexto.empresaActiva;
  if (!empresa && !contexto.esAdminPlataforma) {
    return {
      ok: false,
      error: 'No hay empresa activa: selecciona una empresa antes de crear el cliente.',
    };
  }
  if (empresa && !contexto.esAdminPlataforma && !tieneTipo(empresa, 'agencia')) {
    return { ok: false, error: 'Solo una agencia puede dar de alta clientes.' };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('clientes')
    .insert({
      ...(empresa ? { agencia_propietaria_id: empresa.empresaId } : {}),
      nombre: parsed.data.nombre,
      apellidos: parsed.data.apellidos,
      email: textoONull(parsed.data.email),
      phone: textoONull(limpiarTelefono(parsed.data.telefono)),
      consentimiento_rgpd: parsed.data.consentimientoRgpd,
      proveniencia: textoONull(parsed.data.proveniencia),
      proveniencia_detalle: textoONull(parsed.data.provenienciaDetalle),
      referido_por: textoONull(parsed.data.referidoPor),
    })
    .select('id')
    .single();

  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: 'La base de datos no devolvió el cliente creado.' };

  revalidatePath('/dashboard/clients');
  return { ok: true, data: { clienteId: data.id } };
}

/** Alta de lead en la **agencia activa** (`leads.agencia_id`). */
export async function crearLead(
  input: NuevoLeadInput
): Promise<ResultadoAccion<{ leadId: string }>> {
  const parsed = leadSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };

  const contexto = await obtenerContextoSesion();
  if (!contexto) return { ok: false, error: 'Sesión no válida.' };

  const empresa = contexto.empresaActiva;
  if (!empresa && !contexto.esAdminPlataforma) {
    return {
      ok: false,
      error: 'No hay empresa activa: selecciona una empresa antes de crear el lead.',
    };
  }
  if (empresa && !contexto.esAdminPlataforma && !tieneTipo(empresa, 'agencia')) {
    return { ok: false, error: 'Solo una agencia puede dar de alta leads.' };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('leads')
    .insert({
      ...(empresa ? { agencia_id: empresa.empresaId } : {}),
      first_name: parsed.data.nombre,
      last_name: textoONull(parsed.data.apellidos),
      email: textoONull(parsed.data.email),
      phone: textoONull(limpiarTelefono(parsed.data.telefono)),
      source: parsed.data.origen,
      status: 'nuevo',
      budget: parsed.data.presupuesto,
      personas: textoONull(parsed.data.personas),
      fecha: parsed.data.fecha || null,
      duracion: textoONull(parsed.data.duracion),
      proveniencia: textoONull(parsed.data.proveniencia),
      proveniencia_detalle: textoONull(parsed.data.provenienciaDetalle),
      referido_por: textoONull(parsed.data.referidoPor),
    })
    .select('id')
    .single();

  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: 'La base de datos no devolvió el lead creado.' };

  revalidatePath('/dashboard/leads');
  return { ok: true, data: { leadId: data.id } };
}

/* =============================================================================
 * Proveniencia y referidos del CRM (Bloque 3 de la Fase 7)
 * ============================================================================= */

const crmProvenienciaSchema = z.object({
  proveniencia: provenienciaOpcional,
  provenienciaDetalle: provenienciaDetalleOpcional,
  referidoPor: referidoPorOpcional,
});

const clienteCrmSchema = crmProvenienciaSchema.extend({ clienteId: uuidSchema });
const leadCrmSchema = crmProvenienciaSchema.extend({ leadId: uuidSchema });

export type ClienteCrmInput = z.input<typeof clienteCrmSchema>;
export type LeadCrmInput = z.input<typeof leadCrmSchema>;

/**
 * Edita la proveniencia y el referido de un cliente del CRM.
 *
 * Se usa el cliente de servidor con cookies: el RLS de `clientes` limita la
 * escritura a la agencia propietaria, así que si el cliente pertenece a otra
 * agencia el `UPDATE` no devuelve fila y se responde con un error de negocio.
 */
export async function actualizarClienteCRM(
  input: ClienteCrmInput
): Promise<ResultadoAccion<{ clienteId: string }>> {
  const parsed = clienteCrmSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };

  const contexto = await obtenerContextoSesion();
  if (!contexto) return { ok: false, error: 'Sesión no válida.' };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('clientes')
    .update({
      proveniencia: textoONull(parsed.data.proveniencia),
      proveniencia_detalle: textoONull(parsed.data.provenienciaDetalle),
      referido_por: textoONull(parsed.data.referidoPor),
    })
    .eq('id', parsed.data.clienteId)
    .select('id')
    .maybeSingle();

  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: 'No tienes acceso a este cliente.' };

  revalidatePath('/dashboard/clients');
  revalidatePath('/dashboard/reports');

  return { ok: true, data: { clienteId: data.id } };
}

/**
 * Edita la proveniencia y el referido de un lead del CRM.
 *
 * Mantiene `leads.source` sincronizado con la proveniencia para que los
 * informes y los leads antiguos (que solo tenían `source`) cuenten igual.
 */
export async function actualizarLeadCRM(
  input: LeadCrmInput
): Promise<ResultadoAccion<{ leadId: string }>> {
  const parsed = leadCrmSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };

  const contexto = await obtenerContextoSesion();
  if (!contexto) return { ok: false, error: 'Sesión no válida.' };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('leads')
    .update({
      proveniencia: textoONull(parsed.data.proveniencia),
      proveniencia_detalle: textoONull(parsed.data.provenienciaDetalle),
      referido_por: textoONull(parsed.data.referidoPor),
      ...(parsed.data.proveniencia ? { source: parsed.data.proveniencia } : {}),
    })
    .eq('id', parsed.data.leadId)
    .select('id')
    .maybeSingle();

  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: 'No tienes acceso a este lead.' };

  revalidatePath('/dashboard/leads');
  revalidatePath('/dashboard/reports');

  return { ok: true, data: { leadId: data.id } };
}

/** Experiencia a bordo editable desde Flota (Fase 5, `barcos.experiencias`). */
const experienciaSchema = z.object({
  titulo: z.string().trim().min(2, 'Cada experiencia necesita un título').max(120),
  descripcion: z.string().trim().max(600, 'La descripción es demasiado larga').default(''),
  imagenUrl: z
    .string()
    .trim()
    .max(1024, 'La URL de la imagen es demasiado larga')
    .nullable()
    .default(null),
});

const multimediaSchema = z.object({
  barcoId: uuidSchema,
  imagenes: z
    .array(z.string().trim().min(1).max(1024))
    .max(20, 'Máximo 20 fotos por barco')
    .default([]),
  experiencias: z.array(experienciaSchema).max(12, 'Máximo 12 experiencias').default([]),
});

export type ExperienciaBarcoInput = z.input<typeof experienciaSchema>;
export type MultimediaBarcoInput = z.input<typeof multimediaSchema>;

/**
 * Guarda la galería y las experiencias del barco (Fase 5, v3 §4 #7).
 *
 * El armador sube las fotos desde el navegador al bucket `barcos-media` (la
 * política RLS de Storage le deja escribir solo en su carpeta); esta acción
 * valida con Zod y persiste las URLs **ya ordenadas** en `barcos.imagenes`
 * (`text[]`, el primer elemento es la portada) y las experiencias en
 * `barcos.experiencias`. Se usa el cliente de servidor con cookies: el RLS de
 * `barcos` limita la escritura a los miembros de la empresa armadora.
 */
export async function guardarMultimediaBarco(
  input: MultimediaBarcoInput
): Promise<ResultadoAccion<{ barcoId: string; imagenes: string[] }>> {
  const parsed = multimediaSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };

  const contexto = await obtenerContextoSesion();
  if (!contexto) return { ok: false, error: 'Sesión no válida.' };

  const supabase = await createClient();

  const { data: barco, error: barcoError } = await supabase
    .from('barcos')
    .select('id, empresa_id')
    .eq('id', parsed.data.barcoId)
    .maybeSingle();

  if (barcoError) return { ok: false, error: barcoError.message };
  if (!barco) return { ok: false, error: 'No tienes acceso a este barco.' };

  const esDeMiEmpresa = contexto.membresias.some((m) => m.empresaId === barco.empresa_id);
  if (!esDeMiEmpresa && !contexto.esAdminPlataforma) {
    return { ok: false, error: 'Solo el armador puede editar la multimedia de su flota.' };
  }

  const experiencias: Json = parsed.data.experiencias.map((experiencia) => ({
    titulo: experiencia.titulo,
    descripcion: experiencia.descripcion ?? '',
    imagen_url: experiencia.imagenUrl ?? null,
  }));

  const { error } = await supabase
    .from('barcos')
    .update({ imagenes: parsed.data.imagenes, experiencias })
    .eq('id', parsed.data.barcoId);

  if (error) return { ok: false, error: error.message };

  revalidatePath('/dashboard/boats');
  revalidatePath('/dashboard/proposals');

  return { ok: true, data: { barcoId: parsed.data.barcoId, imagenes: parsed.data.imagenes } };
}

const urlArchivoSchema = z
  .string()
  .trim()
  .max(1024, 'La URL del archivo es demasiado larga')
  .refine(
    (valor) => valor === '' || /^https?:\/\//i.test(valor),
    'La ficha debe ser una URL válida del almacenamiento'
  )
  .nullable();

const fichaTecnicaSchema = z.object({
  barcoId: uuidSchema,
  fichaPdfUrl: urlArchivoSchema,
});

export type FichaTecnicaInput = z.input<typeof fichaTecnicaSchema>;

/**
 * Ficha técnica en PDF del barco (Bloque 1 de mejoras).
 *
 * El armador sube el PDF desde el navegador al bucket `barcos-docs`
 * (`<auth.uid()>/<barco>/…`, 10 MB, solo `application/pdf`); esta acción valida
 * con Zod y guarda la URL pública en `barcos.ficha_pdf_url`. La agencia decide
 * después si el cliente puede descargarla (`barco_media_agencia.mostrar_ficha_pdf`).
 * Se usa el cliente de servidor con cookies: el RLS de `barcos` limita la
 * escritura a los miembros de la empresa armadora.
 */
export async function guardarFichaTecnicaBarco(
  input: FichaTecnicaInput
): Promise<ResultadoAccion<{ barcoId: string; fichaPdfUrl: string | null }>> {
  const parsed = fichaTecnicaSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };

  const contexto = await obtenerContextoSesion();
  if (!contexto) return { ok: false, error: 'Sesión no válida.' };

  const supabase = await createClient();

  const { data: barco, error: barcoError } = await supabase
    .from('barcos')
    .select('id, empresa_id')
    .eq('id', parsed.data.barcoId)
    .maybeSingle();

  if (barcoError) return { ok: false, error: barcoError.message };
  if (!barco) return { ok: false, error: 'No tienes acceso a este barco.' };

  const esDeMiEmpresa = contexto.membresias.some((m) => m.empresaId === barco.empresa_id);
  if (!esDeMiEmpresa && !contexto.esAdminPlataforma) {
    return { ok: false, error: 'Solo el armador puede editar la ficha técnica de su flota.' };
  }

  const fichaPdfUrl =
    parsed.data.fichaPdfUrl && parsed.data.fichaPdfUrl !== '' ? parsed.data.fichaPdfUrl : null;

  const { error } = await supabase
    .from('barcos')
    .update({ ficha_pdf_url: fichaPdfUrl })
    .eq('id', parsed.data.barcoId);

  if (error) return { ok: false, error: error.message };

  revalidatePath('/dashboard/boats');
  revalidatePath('/dashboard/proposals');

  return { ok: true, data: { barcoId: parsed.data.barcoId, fichaPdfUrl } };
}



/**
 * Alta de propuesta en la **agencia activa** (`propuestas.agencia_id`).
 * `precio` es el **precio base del barco** (tarifa del armador) y
 * `margenAgencia` la tarifa propia de la agencia: `total_price` guarda la suma,
 * que es lo que `private.lineas_propuesta` desglosa como línea `tarifa_agencia`.
 */
export async function crearPropuesta(
  input: NuevaPropuestaInput
): Promise<ResultadoAccion<{ propuestaId: string }>> {
  const parsed = propuestaSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };

  const contexto = await obtenerContextoSesion();
  if (!contexto) return { ok: false, error: 'Sesión no válida.' };

  const empresa = contexto.empresaActiva;
  if (!empresa && !contexto.esAdminPlataforma) {
    return {
      ok: false,
      error: 'No hay empresa activa: selecciona una empresa antes de crear la propuesta.',
    };
  }
  if (empresa && !contexto.esAdminPlataforma && !tieneTipo(empresa, 'agencia')) {
    return { ok: false, error: 'Solo una agencia puede crear propuestas.' };
  }

  const supabase = await createClient();
  const margen = parsed.data.margenAgencia ?? 0;
  const total = Math.round((parsed.data.precio + margen) * 100) / 100;

  const { data, error } = await supabase
    .from('propuestas')
    .insert({
      ...(empresa ? { agencia_id: empresa.empresaId } : {}),
      cliente_id: parsed.data.clienteId,
      barco_id: parsed.data.barcoId,
      fecha: parsed.data.fecha,
      clave_franja: parsed.data.claveFranja,
      base_price: parsed.data.precio,
      total_price: total,
      moneda: parsed.data.moneda,
      status: 'borrador',
    })
    .select('id')
    .single();

  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: 'La base de datos no devolvió la propuesta creada.' };

  revalidatePath('/dashboard/proposals');
  return { ok: true, data: { propuestaId: data.id } };
}
