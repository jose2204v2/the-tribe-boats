'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createAdminClient } from '@/utils/supabase-admin';
import { obtenerContextoSesion } from '@/app/actions/sesion';
import { consultarFranjasDisponibles } from '@/app/actions/franjas';
import { limitar } from '@/utils/rate-limit';
import { limpiarTelefono } from '@/utils/telefonos';
import { fechaHoyISO, type ResultadoAccion } from '@/utils/operacion';
import { esModoFlotaGlobal, tieneTipo, type ContextoSesion } from '@/utils/sesion';
import type { Database } from '@/utils/database.types';
import {
  ANIO_HISTORICO_DESDE,
  ANIO_HISTORICO_HASTA,
  ESTADOS_IMPORTADOS,
  normalizarTexto,
  parsearImporte,
  type EstadoImportado,
  type FilaImportada,
} from '@/utils/importador-reservas';

/**
 * Importador de reservas históricas (migración `0051`) y alta manual de
 * reservas futuras (temporada 2027) desde `/dashboard/reservations`.
 *
 * - `importarReservasHistoricas`: recibe las filas revisadas por el armador
 *   (ya extraídas del PDF en `/api/reservas/extraer-pdf`), resuelve/crea el
 *   cliente y escribe reservas con `es_historica = true`. No manda emails,
 *   no toca Stripe y no bloquea `disponibilidad`; los triggers (`0052`) se
 *   saltan los efectos secundarios para estas filas.
 * - `crearReservaManual`: alta real (viva) del armador/admin para 2027.
 *   Valida fecha futura, franja vigente del barco y ausencia de choques, y
 *   bloquea la franja en `disponibilidad` con service role (esa tabla solo
 *   tiene políticas de lectura; la escritura es server-side tras validar
 *   permiso, barco y franja libre).
 *
 * Gate común: administrador de plataforma o cualquier miembro activo
 * (`membresias`) de la empresa armadora dueña del barco
 * (`barcos.empresa_id`), aunque no sea la empresa activa de la sesión.
 * Una vez superado el gate por barco (y el de flota de la acción), **todo** el
 * flujo —lecturas de `barcos`/`clientes`, altas de `clientes`, choques,
 * `disponibilidad`, `reservas`, `reserva_contratos` y rollbacks— se ejecuta con
 * `createAdminClient()` (service role): la RLS de `clientes` solo deja insertar
 * a la agencia dueña y el alta de reservas con un JWT de usuario fallaba con
 * `42501` en el trigger del checklist (`private.fn_sync_checklist_reserva`,
 * migración `0055`). El gate de permisos se hace siempre en servidor antes de
 * tocar la service role.
 */

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const RE_HASH = /^[0-9a-f]{64}$/i;
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** `reservas.origen_registro` de las filas importadas del libro en PDF. */
const ORIGEN_IMPORTACION = 'pdf_historico';
/** `reservas.origen_registro` de las altas manuales del dashboard. */
const ORIGEN_MANUAL = 'manual_admin';

const uuidSchema = z.string().regex(RE_UUID, 'Identificador inválido');
const fechaSchema = z.string().regex(RE_FECHA, 'La fecha debe tener formato YYYY-MM-DD');
const emailSchema = z
  .string()
  .trim()
  .max(160, 'El email es demasiado largo')
  .refine((valor) => valor === '' || RE_EMAIL.test(valor), 'El email no tiene un formato válido');

const estadoImportadoSchema = z.enum(
  ESTADOS_IMPORTADOS as unknown as [EstadoImportado, ...EstadoImportado[]]
);

const filaImportadaSchema = z.object({
  id: z.string().trim().min(1).max(64),
  fecha: fechaSchema,
  barcoId: uuidSchema.nullable(),
  barcoTexto: z.string().trim().max(120).optional().default(''),
  claveFranja: z.string().trim().max(120).optional().default(''),
  clienteNombre: z.string().trim().max(120).optional().default(''),
  clienteApellidos: z.string().trim().max(160).optional().default(''),
  clienteEmail: emailSchema.optional().default(''),
  clienteTelefono: z.string().trim().max(40).optional().default(''),
  total: z.string().trim().max(40).optional().default(''),
  estado: estadoImportadoSchema,
  notas: z.string().trim().max(500).optional().default(''),
  lineaOriginal: z.string().trim().max(600).optional().default(''),
  avisos: z.array(z.string().trim().max(160)).max(20).optional().default([]),
});

const importacionSchema = z.object({
  archivoNombre: z.string().trim().max(160).optional().default(''),
  /** SHA-256 del PDF (o del texto pegado): llave de idempotencia. */
  hash: z.string().regex(RE_HASH, 'La huella del archivo no es válida'),
  filas: z
    .array(filaImportadaSchema)
    .min(1, 'No hay reservas que importar')
    .max(2000, 'Demasiadas filas para una sola importación'),
});

export type ImportacionInput = z.input<typeof importacionSchema>;

export type ResultadoImportacion = {
  total: number;
  importadas: number;
  omitidas: number;
  clientesCreados: number;
  errores: string[];
};

const reservaManualSchema = z.object({
  barcoId: uuidSchema,
  fecha: fechaSchema,
  claveFranja: z.string().trim().min(1, 'Elige una franja').max(120),
  total: z.string().trim().max(40).optional().default(''),
  estado: z.enum(['pendiente_pago', 'confirmada', 'pagada']).optional().default('confirmada'),
  /** Cliente ya existente (visible para la sesión); si va vacío se da de alta. */
  clienteId: uuidSchema.nullable().optional().default(null),
  clienteNombre: z.string().trim().max(120).optional().default(''),
  clienteApellidos: z.string().trim().max(160).optional().default(''),
  clienteEmail: emailSchema.optional().default(''),
  clienteTelefono: z.string().trim().max(40).optional().default(''),
  notas: z.string().trim().max(500).optional().default(''),
  /** 0053: nombre del capitán de la salida (texto libre, guardado en `reservas.capitan_nombre`). */
  capitanNombre: z.string().trim().max(120).optional().default(''),
  /** 0053: contrato ya firmado fuera de la plataforma (por defecto sí) ⇒ QR inmediato. */
  contratoFirmadoExternamente: z.boolean().optional().default(true),
  /** 0053: moneda del importe total (EUR/USD/GBP). */
  moneda: z.enum(['EUR', 'USD', 'GBP']).optional().default('EUR'),
});

export type NuevaReservaManualInput = z.input<typeof reservaManualSchema>;

function zodMessage(error: z.ZodError): string {
  return error.issues.map((issue) => issue.message).join(' · ');
}

/** Texto vacío → `NULL` (evita filas con `''` en columnas opcionales). */
const textoONull = (valor: string) => {
  const limpio = valor.trim();
  return limpio === '' ? null : limpio;
};

/** ¿La sesión tiene una membresía activa en la empresa indicada? */
function esMiembroActivoDe(contexto: ContextoSesion, empresaId: string | null): boolean {
  if (!empresaId) return false;
  return contexto.membresias.some(
    (membresia) => membresia.activo && membresia.empresaId === empresaId
  );
}

/**
 * ¿Puede usar el importador y el alta manual? Administrador de plataforma,
 * modo flota global (armador puro) o cualquier miembro activo (`membresias`);
 * el barco concreto se valida después con `puedeEscribirEnBarco`.
 */
function puedeGestionarFlota(contexto: ContextoSesion): boolean {
  if (contexto.esAdminPlataforma) return true;
  if (esModoFlotaGlobal(contexto)) return true;
  if (tieneTipo(contexto.empresaActiva, 'armador')) return true;
  return contexto.membresias.some((membresia) => membresia.activo);
}

/**
 * Gate de escritura sobre un barco concreto: administrador de plataforma o
 * cualquier miembro activo de la empresa dueña del barco
 * (`barcos.empresa_id`), aunque esa empresa no sea la empresa activa de la
 * sesión (p. ej. un usuario con agencia activa y membresía activa en la
 * armadora). Un barco sin empresa dueña solo lo puede escribir un admin o un
 * armador en modo flota global.
 */
function puedeEscribirEnBarco(contexto: ContextoSesion, empresaBarco: string | null): boolean {
  if (contexto.esAdminPlataforma) return true;
  if (!empresaBarco) {
    return esModoFlotaGlobal(contexto) || tieneTipo(contexto.empresaActiva, 'armador');
  }
  return esMiembroActivoDe(contexto, empresaBarco);
}

/** Traduce los errores de Postgres al crear reservas a mensajes de negocio. */
function mensajeReserva(error: { code?: string; message: string }): string {
  if (error.code === '42501') return 'No tienes permiso para escribir reservas en esa flota.';
  if (error.code === '23505') return 'Esa franja ya está ocupada para ese barco y esa fecha.';
  return error.message;
}

/** Errores de fila de un lote, recortados para que quepan en la UI. */
function resumenErrores(errores: string[], porDefecto: string): string {
  if (errores.length === 0) return porDefecto;
  const visibles = errores.slice(0, 4).join(' · ');
  return errores.length > 4 ? `${visibles} · (+${errores.length - 4} más)` : visibles;
}

/** Texto original de la fila + avisos del revisor, para `notas_migracion`. */
function notasMigracion(fila: FilaImportada): string | null {
  const partes: string[] = [];
  if (fila.lineaOriginal) partes.push(fila.lineaOriginal);
  if (fila.avisos.length > 0) partes.push(`Avisos: ${fila.avisos.join('; ')}`);
  const texto = partes.join(' · ').trim();
  return texto === '' ? null : texto.slice(0, 1000);
}

/* =============================================================================
 * Clientes: reutilizar por email / teléfono / nombre y dar de alta si es nuevo
 * ============================================================================= */

type ClienteAdmin = ReturnType<typeof createAdminClient>;

type DatosCliente = {
  nombre: string;
  apellidos: string;
  email: string;
  telefono: string;
};

type ClavesCliente = { email: string; telefono: string; nombre: string };

/** Normaliza los datos del cliente y sus tres llaves de búsqueda. */
function normalizarCliente(datos: DatosCliente): { datos: DatosCliente; claves: ClavesCliente } {
  const email = datos.email.trim().toLowerCase();
  const telefono = limpiarTelefono(datos.telefono);
  const nombre = datos.nombre.trim();
  const apellidos = datos.apellidos.trim();
  return {
    datos: { nombre, apellidos, email, telefono },
    claves: {
      email,
      telefono: telefono.length >= 7 ? telefono : '',
      nombre: normalizarTexto(`${nombre} ${apellidos}`),
    },
  };
}

type MapasClientes = {
  porEmail: Map<string, string>;
  porTelefono: Map<string, string>;
  porNombre: Map<string, string>;
};

type FilaCliente = {
  id: string;
  nombre: string;
  apellidos: string;
  email: string | null;
  phone: string | null;
};

function indexarCliente(mapas: MapasClientes, fila: FilaCliente): void {
  const { claves } = normalizarCliente({
    nombre: fila.nombre ?? '',
    apellidos: fila.apellidos ?? '',
    email: fila.email ?? '',
    telefono: fila.phone ?? '',
  });
  if (claves.email && !mapas.porEmail.has(claves.email)) mapas.porEmail.set(claves.email, fila.id);
  if (claves.telefono && !mapas.porTelefono.has(claves.telefono)) {
    mapas.porTelefono.set(claves.telefono, fila.id);
  }
  if (claves.nombre && !mapas.porNombre.has(claves.nombre)) {
    mapas.porNombre.set(claves.nombre, fila.id);
  }
}

function buscarClienteEnMapas(mapas: MapasClientes, claves: ClavesCliente): string | null {
  if (claves.email) {
    const porEmail = mapas.porEmail.get(claves.email);
    if (porEmail) return porEmail;
  }
  if (claves.telefono) {
    const porTelefono = mapas.porTelefono.get(claves.telefono);
    if (porTelefono) return porTelefono;
  }
  if (claves.nombre) {
    const porNombre = mapas.porNombre.get(claves.nombre);
    if (porNombre) return porNombre;
  }
  return null;
}

/**
 * Clientes indexados por email, teléfono y nombre normalizado para reutilizar
 * en el importador y en el alta manual. Se lee con service role (el permiso de
 * flota ya está validado en la acción); tope de 5000 filas para no traer todo
 * el CRM en cada importación.
 */
async function cargarMapasClientes(admin: ClienteAdmin): Promise<MapasClientes> {
  const mapas: MapasClientes = {
    porEmail: new Map(),
    porTelefono: new Map(),
    porNombre: new Map(),
  };
  const { data } = await admin
    .from('clientes')
    .select('id, nombre, apellidos, email, phone')
    .order('created_at', { ascending: false })
    .limit(5000);
  for (const fila of data ?? []) indexarCliente(mapas, fila);
  return mapas;
}

/**
 * Alta de cliente desde el importador o el alta manual. La RLS de `clientes`
 * solo deja insertar a la agencia dueña: el armador (modo flota global) y el
 * admin escriben con la service role después de superar el gate de permisos.
 * La empresa activa se guarda como `agencia_propietaria_id` (dueño del
 * registro) para que el cliente quede dentro del tenant que lo creó.
 */
async function crearClienteAdmin(
  admin: ClienteAdmin,
  empresaId: string | null,
  datos: DatosCliente
): Promise<ResultadoAccion<string>> {
  const { data, error } = await admin
    .from('clientes')
    .insert({
      ...(empresaId ? { agencia_propietaria_id: empresaId } : {}),
      nombre: datos.nombre,
      apellidos: datos.apellidos,
      email: textoONull(datos.email),
      phone: textoONull(datos.telefono),
      consentimiento_rgpd: false,
    })
    .select('id')
    .single();

  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: 'La base de datos no devolvió el cliente creado.' };
  return { ok: true, data: data.id };
}

/* =============================================================================
 * Importador de reservas históricas (2023-2026)
 * ============================================================================= */

type FilaReservaInsert = Database['public']['Tables']['reservas']['Insert'];

/** Llave de idempotencia del importador (índice `uq_reservas_archivo_origen`). */
function claveImportacion(
  barcoId: string | null,
  fecha: string,
  claveFranja: string
): string {
  return `${barcoId ?? ''}|${fecha}|${claveFranja}`;
}

/**
 * Importa (o reintenta) un lote de reservas históricas revisadas en el
 * importador. La idempotencia la da el índice único parcial
 * `uq_reservas_archivo_origen` (`archivo_origen_hash`, `barco_id`, `fecha`,
 * `clave_franja`): las filas que ya entraron con el mismo archivo se omiten
 * (se comprueban antes de insertar, incluidos los duplicados del propio lote),
 * así que reimportar el mismo PDF no duplica reservas.
 */
export async function importarReservasHistoricas(
  input: ImportacionInput
): Promise<ResultadoAccion<ResultadoImportacion>> {
  const parsed = importacionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };

  const contexto = await obtenerContextoSesion();
  if (!contexto) return { ok: false, error: 'Sesión no válida.' };
  if (!puedeGestionarFlota(contexto)) {
    return {
      ok: false,
      error:
        'Solo un administrador o un miembro activo de la empresa armadora puede importar reservas históricas.',
    };
  }

  const gate = limitar(`reservas-importar:${contexto.usuarioId}`, 10, 60_000);
  if (!gate.permitido) {
    return {
      ok: false,
      error: `Demasiadas importaciones seguidas. Reintenta en ${gate.reintentarEnSegundos} s.`,
    };
  }

  const admin = createAdminClient();
  // Flota completa con service role: cada fila se valida después barco a barco
  // con `puedeEscribirEnBarco` (membresía activa en la empresa dueña o admin).
  const { data: barcosData, error: barcosError } = await admin
    .from('barcos')
    .select('id, empresa_id');
  if (barcosError) return { ok: false, error: 'No se ha podido cargar la flota.' };
  const empresasPorBarco = new Map<string, string | null>(
    (barcosData ?? []).map((barco) => [barco.id, barco.empresa_id])
  );

  const errores: string[] = [];
  const revisadas: Array<{ fila: FilaImportada; total: number }> = [];

  parsed.data.filas.forEach((fila, indice) => {
    const etiqueta = `Fila ${indice + 1} (${fila.fecha})`;
    const anio = Number(fila.fecha.slice(0, 4));
    if (anio < ANIO_HISTORICO_DESDE || anio > ANIO_HISTORICO_HASTA) {
      errores.push(
        `${etiqueta}: solo se importan reservas de ${ANIO_HISTORICO_DESDE} a ${ANIO_HISTORICO_HASTA}.`
      );
      return;
    }
    if (!fila.barcoId) {
      errores.push(`${etiqueta}: elige el barco.`);
      return;
    }
    if (!empresasPorBarco.has(fila.barcoId)) {
      errores.push(`${etiqueta}: ese barco no está en tu flota.`);
      return;
    }
    if (!puedeEscribirEnBarco(contexto, empresasPorBarco.get(fila.barcoId) ?? null)) {
      errores.push(`${etiqueta}: no tienes permiso para importar reservas en ese barco.`);
      return;
    }
    if (fila.claveFranja === '') {
      errores.push(`${etiqueta}: indica la franja.`);
      return;
    }
    if (fila.clienteNombre === '') {
      errores.push(`${etiqueta}: indica el nombre del cliente.`);
      return;
    }
    const total = parsearImporte(fila.total);
    if (total === null || total < 0) {
      errores.push(`${etiqueta}: el importe no es válido.`);
      return;
    }
    revisadas.push({ fila, total });
  });

  if (revisadas.length === 0) {
    return { ok: false, error: resumenErrores(errores, 'No hay filas válidas que importar.') };
  }

  const empresaId = contexto.empresaActiva?.empresaId ?? null;
  const mapas = await cargarMapasClientes(admin);
  let clientesCreados = 0;

  const filasReserva: FilaReservaInsert[] = [];
  const hash = parsed.data.hash.toLowerCase();

  // Idempotencia: lo que ya entró con este mismo archivo no se vuelve a crear.
  // Se lee con service role para que el filtro no dependa de la RLS del usuario.
  const { data: yaImportadas, error: yaError } = await admin
    .from('reservas')
    .select('barco_id, fecha, clave_franja')
    .eq('archivo_origen_hash', hash);
  if (yaError) {
    return { ok: false, error: 'No se ha podido comprobar qué filas ya estaban importadas.' };
  }
  const clavesVistas = new Set<string>();
  for (const previa of yaImportadas ?? []) {
    clavesVistas.add(claveImportacion(previa.barco_id, previa.fecha, previa.clave_franja));
  }
  let omitidas = 0;

  for (const { fila, total } of revisadas) {
    const clave = claveImportacion(fila.barcoId, fila.fecha, fila.claveFranja);
    if (clavesVistas.has(clave)) {
      omitidas += 1;
      continue;
    }
    clavesVistas.add(clave);

    const { datos, claves } = normalizarCliente({
      nombre: fila.clienteNombre,
      apellidos: fila.clienteApellidos,
      email: fila.clienteEmail,
      telefono: fila.clienteTelefono,
    });

    let clienteId = buscarClienteEnMapas(mapas, claves);
    if (!clienteId) {
      // El cliente se cuelga de la empresa dueña del barco (tenant del alta).
      const empresaBarco = empresasPorBarco.get(fila.barcoId ?? '') ?? empresaId;
      const creado = await crearClienteAdmin(admin, empresaBarco, datos);
      if (!creado.ok) {
        errores.push(`${fila.fecha} · ${fila.clienteNombre}: ${creado.error}`);
        continue;
      }
      clienteId = creado.data;
      clientesCreados += 1;
      indexarCliente(mapas, {
        id: clienteId,
        nombre: datos.nombre,
        apellidos: datos.apellidos,
        email: datos.email,
        phone: datos.telefono,
      });
    }

    filasReserva.push({
      proposal_id: null,
      cliente_id: clienteId,
      barco_id: fila.barcoId,
      fecha: fila.fecha,
      clave_franja: fila.claveFranja,
      status: fila.estado,
      total_price: total,
      notas_especiales: textoONull(fila.notas),
      es_historica: true,
      origen_registro: ORIGEN_IMPORTACION,
      archivo_origen_hash: hash,
      notas_migracion: notasMigracion(fila),
    });
  }

  if (filasReserva.length === 0) {
    if (omitidas > 0) {
      return {
        ok: true,
        data: {
          total: parsed.data.filas.length,
          importadas: 0,
          omitidas,
          clientesCreados,
          errores: errores.slice(0, 20),
        },
      };
    }
    return { ok: false, error: resumenErrores(errores, 'No se ha podido preparar ninguna reserva.') };
  }

  // Escritura con service role tras validar permiso, barco y filas: evita el
  // `42501` que devuelve el alta desde un JWT de usuario.
  const { data: insertadas, error: insertError } = await admin
    .from('reservas')
    .insert(filasReserva)
    .select('id');

  if (insertError) {
    // Carrera con otra importación del mismo archivo: el índice parcial frena
    // el duplicado y se pide reintentar (las filas ya dentro quedan omitidas).
    if (insertError.code === '23505' && insertError.message.includes('uq_reservas_archivo_origen')) {
      return {
        ok: false,
        error: 'Alguna fila ya se había importado con este archivo. Reabre el importador y repite la carga.',
      };
    }
    return { ok: false, error: mensajeReserva(insertError) };
  }

  const importadas = insertadas?.length ?? 0;
  omitidas += Math.max(filasReserva.length - importadas, 0);

  revalidatePath('/dashboard/reservations');
  revalidatePath('/dashboard/calendar');
  if (clientesCreados > 0) revalidatePath('/dashboard/clients');

  return {
    ok: true,
    data: {
      total: parsed.data.filas.length,
      importadas,
      omitidas,
      clientesCreados,
      errores: errores.slice(0, 20),
    },
  };
}

/* =============================================================================
 * Alta manual de reserva (temporada 2027)
 * ============================================================================= */

type FilaDisponibilidad = {
  id: string;
  estado: Database['public']['Enums']['boat_status'] | null;
  expires_at: string | null;
  agencia_reservada_id: string | null;
  reserva_externa_id: string | null;
};

/** ¿La franja ya está tomada? Misma semántica que `buscarChoqueDeFranjas`. */
function franjaOcupada(fila: FilaDisponibilidad): boolean {
  if (fila.estado === 'reservado') return true;
  if (fila.estado === 'tbc' && fila.agencia_reservada_id) return true;
  return false;
}

/**
 * Crea una reserva viva (no histórica) desde el dashboard del armador/admin.
 *
 * Pasos: permiso → fecha futura → franja del catálogo vigente del barco →
 * cliente existente o alta → sin choque con reservas vivas ni franjas tomadas
 * → bloqueo de la franja en `disponibilidad` → inserción de la reserva.
 * Si la reserva falla, se deshace el bloqueo de `disponibilidad`.
 *
 * 0053: guarda `moneda` y `capitan_nombre` en la reserva y, cuando la casilla
 * «Contrato ya firmado externamente» está activa (por defecto), crea el snapshot
 * de `reserva_contratos` con firma externa para que el QR de embarque esté
 * disponible al instante. Si el contrato falla, se revierte toda el alta.
 */
export async function crearReservaManual(
  input: NuevaReservaManualInput
): Promise<ResultadoAccion<{ reservaId: string; contratoExterno: boolean }>> {
  const parsed = reservaManualSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };
  const datos = parsed.data;

  const contexto = await obtenerContextoSesion();
  if (!contexto) return { ok: false, error: 'Sesión no válida.' };
  if (!puedeGestionarFlota(contexto)) {
    return {
      ok: false,
      error: 'Solo un administrador o un miembro activo de la empresa armadora puede crear reservas manuales.',
    };
  }

  const gate = limitar(`reservas-manual:${contexto.usuarioId}`, 30, 60_000);
  if (!gate.permitido) {
    return {
      ok: false,
      error: `Demasiadas altas seguidas. Reintenta en ${gate.reintentarEnSegundos} s.`,
    };
  }

  if (datos.fecha < fechaHoyISO()) {
    return { ok: false, error: 'Solo se pueden crear reservas para hoy o fechas futuras.' };
  }

  const total = parsearImporte(datos.total);
  if (total === null || total < 0) return { ok: false, error: 'El importe total no es válido.' };

  const admin = createAdminClient();
  const empresaId = contexto.empresaActiva?.empresaId ?? null;

  // 1 · Barco y gate de escritura. La lectura va con service role para que la
  // RLS no oculte barcos de una empresa donde el usuario es miembro activo
  // aunque su empresa activa de sesión sea otra (p. ej. agencia + armadora).
  const { data: barco, error: barcoError } = await admin
    .from('barcos')
    .select('id, empresa_id')
    .eq('id', datos.barcoId)
    .maybeSingle();
  if (barcoError) return { ok: false, error: barcoError.message };
  if (!barco) return { ok: false, error: 'No tienes acceso a ese barco.' };
  if (!puedeEscribirEnBarco(contexto, barco.empresa_id)) {
    return { ok: false, error: 'No tienes permiso para escribir reservas en esa flota.' };
  }

  // Tenant del alta: la empresa dueña del barco (el cliente nuevo se cuelga de
  // ella); si el barco no tiene empresa, la empresa activa de la sesión.
  const empresaBarco = barco.empresa_id ?? empresaId;

  // 2 · Franja: tiene que salir del catálogo vigente del barco para esa fecha.
  const franjas = await consultarFranjasDisponibles({ barcoId: datos.barcoId, fecha: datos.fecha });
  if (!franjas.ok) return { ok: false, error: franjas.error };
  if (!franjas.data.some((franja) => franja.clave === datos.claveFranja)) {
    return { ok: false, error: 'La franja elegida no está disponible para ese barco y fecha.' };
  }

  // 3 · Cliente existente (el selector de la UI ya lo filtra por RLS) o alta nueva.
  let clienteId: string | null = datos.clienteId;
  if (clienteId) {
    const { data: cliente, error: clienteError } = await admin
      .from('clientes')
      .select('id')
      .eq('id', clienteId)
      .maybeSingle();
    if (clienteError) return { ok: false, error: clienteError.message };
    if (!cliente) return { ok: false, error: 'No tienes acceso a ese cliente.' };
  } else {
    const { datos: limpios, claves } = normalizarCliente({
      nombre: datos.clienteNombre,
      apellidos: datos.clienteApellidos,
      email: datos.clienteEmail,
      telefono: datos.clienteTelefono,
    });
    if (limpios.nombre === '') {
      return { ok: false, error: 'Indica el nombre del cliente o elige uno existente.' };
    }
    const mapas = await cargarMapasClientes(admin);
    clienteId = buscarClienteEnMapas(mapas, claves);
    if (!clienteId) {
      const creado = await crearClienteAdmin(admin, empresaBarco, limpios);
      if (!creado.ok) return { ok: false, error: creado.error };
      clienteId = creado.data;
      revalidatePath('/dashboard/clients');
    }
  }
  const clienteFinal = clienteId;
  if (!clienteFinal) return { ok: false, error: 'No se ha podido resolver el cliente.' };

  // 4 · Choque con una reserva viva (mismo barco, fecha y franja). Se comprueba
  // con service role para que la RLS del usuario no oculte reservas de agencia.
  const { data: choques, error: choquesError } = await admin
    .from('reservas')
    .select('id')
    .eq('barco_id', datos.barcoId)
    .eq('fecha', datos.fecha)
    .eq('clave_franja', datos.claveFranja)
    .eq('es_historica', false)
    .or('status.is.null,status.neq.cancelada')
    .limit(1);
  if (choquesError) return { ok: false, error: choquesError.message };
  if (choques && choques.length > 0) {
    return { ok: false, error: 'Ya hay una reserva activa en esa franja para ese barco y fecha.' };
  }

  // 5 · Estado de la franja en `disponibilidad` (clave única barco+fecha+franja).
  const { data: existentes, error: dispError } = await admin
    .from('disponibilidad')
    .select('id, estado, expires_at, agencia_reservada_id, reserva_externa_id')
    .eq('barco_id', datos.barcoId)
    .eq('fecha', datos.fecha)
    .eq('clave_franja', datos.claveFranja)
    .limit(5);
  if (dispError) return { ok: false, error: dispError.message };

  const filasFranja: FilaDisponibilidad[] = existentes ?? [];
  const filaFranja = filasFranja[0] ?? null;
  if (filaFranja && franjaOcupada(filaFranja)) {
    return { ok: false, error: 'Esa franja ya está ocupada para ese barco y fecha.' };
  }

  // 6 · Bloqueo de la franja. `disponibilidad` no tiene políticas de escritura
  // para el armador: se escribe con service role tras validar permiso y barco.
  const bloqueo = {
    estado: 'reservado' as const,
    expires_at: null,
    agencia_reservada_id: null,
    reserva_externa_id: null,
  };

  if (filaFranja) {
    const { error: upError } = await admin
      .from('disponibilidad')
      .update(bloqueo)
      .eq('id', filaFranja.id);
    if (upError) return { ok: false, error: upError.message };
  } else {
    const { error: inError } = await admin.from('disponibilidad').insert({
      barco_id: datos.barcoId,
      fecha: datos.fecha,
      clave_franja: datos.claveFranja,
      franja_id: null,
      ...bloqueo,
    });
    if (inError) return { ok: false, error: inError.message };
  }

  // 7 · Reserva viva con service role (permiso y barco ya validados): el alta
  // desde un JWT de usuario podía fallar con `42501`. Si falla, se libera la
  // franja que acabamos de bloquear.
  const { data: reserva, error: reservaError } = await admin
    .from('reservas')
    .insert({
      proposal_id: null,
      cliente_id: clienteFinal,
      barco_id: datos.barcoId,
      fecha: datos.fecha,
      clave_franja: datos.claveFranja,
      status: datos.estado,
      total_price: total,
      notas_especiales: textoONull(datos.notas),
      es_historica: false,
      origen_registro: ORIGEN_MANUAL,
      moneda: datos.moneda,
      capitan_nombre: textoONull(datos.capitanNombre),
    })
    .select('id')
    .single();

  /** Deshace el bloqueo de la franja si el alta no llega a completarse. */
  const liberarBloqueo = async () => {
    if (filaFranja) {
      await admin
        .from('disponibilidad')
        .update({
          estado: filaFranja.estado,
          expires_at: filaFranja.expires_at,
          agencia_reservada_id: filaFranja.agencia_reservada_id,
          reserva_externa_id: filaFranja.reserva_externa_id,
        })
        .eq('id', filaFranja.id);
    } else {
      await admin
        .from('disponibilidad')
        .delete()
        .eq('barco_id', datos.barcoId)
        .eq('fecha', datos.fecha)
        .eq('clave_franja', datos.claveFranja)
        .eq('estado', 'reservado');
    }
  };

  if (reservaError || !reserva) {
    await liberarBloqueo();
    return {
      ok: false,
      error: reservaError
        ? mensajeReserva(reservaError)
        : 'La base de datos no devolvió la reserva creada.',
    };
  }

  // 8 · 0053: contrato ya firmado fuera de la plataforma ⇒ se crea el snapshot
  // de `reserva_contratos` con el marcador de firma externa. El gate del QR
  // (`existeContratoFirmado`) se abre al instante y el pase de embarque ya se
  // puede mostrar. Si falla, se revierte el alta completa.
  if (datos.contratoFirmadoExternamente) {
    const contrato = await crearContratoExterno(admin, {
      reservaId: reserva.id,
      clienteId: clienteFinal,
      capitanNombre: datos.capitanNombre,
    });
    if (!contrato.ok) {
      await admin.from('reservas').delete().eq('id', reserva.id);
      await liberarBloqueo();
      return { ok: false, error: contrato.error };
    }
  }

  revalidatePath('/dashboard/reservations');
  revalidatePath('/dashboard/calendar');

  return { ok: true, data: { reservaId: reserva.id, contratoExterno: datos.contratoFirmadoExternamente } };
}

/**
 * 0053: snapshot de contrato «firmado externamente» para el alta manual.
 * Cumple los CHECK de `reserva_contratos` (`titular_nombre` ≥ 2,
 * `titular_documento` ≥ 3, `capitan_nombre` ≥ 2, `texto_contrato` ≥ 20 y
 * `firma_datos = 'firmado_externamente'`, permitido por la migración 0053).
 */
async function crearContratoExterno(
  admin: ReturnType<typeof createAdminClient>,
  datos: { reservaId: string; clienteId: string; capitanNombre: string }
): Promise<ResultadoAccion<true>> {
  const { data: cliente } = await admin
    .from('clientes')
    .select('nombre, apellidos')
    .eq('id', datos.clienteId)
    .maybeSingle();
  const titular =
    [cliente?.nombre, cliente?.apellidos].filter(Boolean).join(' ').trim() || 'Cliente';
  const capitan = datos.capitanNombre.trim() || 'Capitán por asignar';

  const { error } = await admin.from('reserva_contratos').insert({
    reserva_id: datos.reservaId,
    capitan_id: null,
    capitan_nombre: capitan,
    titular_nombre: titular.length >= 2 ? titular : 'Cliente',
    titular_documento: 'Firmado externamente',
    acompanantes: [],
    texto_contrato:
      'Contrato firmado externamente fuera de la plataforma (alta manual). El armador conserva el documento original.',
    firma_datos: 'firmado_externamente',
    firmado_externamente: true,
  });

  if (error) {
    return { ok: false, error: `No se pudo registrar el contrato externo: ${error.message}` };
  }
  return { ok: true, data: true };
}
