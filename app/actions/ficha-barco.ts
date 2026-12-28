'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/utils/server';
import { obtenerContextoSesion } from '@/app/actions/sesion';
import type { ResultadoAccion } from '@/utils/operacion';
import {
  fichaAJson,
  fichaBarcoSchema,
  seguroAJson,
  seguroPrivadoSchema,
  type FichaBarcoInput,
  type SeguroPrivadoInput,
} from '@/utils/ficha-barco';
import {
  puntoEmbarqueAColumnas,
  puntoEmbarqueSchema,
  type PuntoEmbarqueInput,
} from '@/utils/punto-embarque';

/**
 * Ficha técnica extendida y seguro privado del barco (0048).
 *
 * - `barcos.ficha_extendida`: eslora, manga, calado, año, motor, puerto base,
 *   amenidades, incluye / no incluye, rutas de combustible y camarotes.
 * - `barcos.seguro_privado`: aseguradora, póliza, vencimiento, cobertura,
 *   teléfono de asistencia y notas. Solo la edita el armador (o el admin).
 * - `barcos.embarque_*` (0057): dirección, coordenadas y enlace de Google Maps
 *   del punto de embarque que se pinta en el pase QR.
 *
 * Las tres Server Actions validan con los schemas de `utils/ficha-barco.ts` y
 * `utils/punto-embarque.ts`, y exigen que la empresa activa sea la armadora del
 * barco.
 */

function zodMessage(error: z.ZodError): string {
  return error.issues.map((issue) => issue.message).join(' · ');
}

type ClienteServidor = Awaited<ReturnType<typeof createClient>>;

type Autorizacion = { ok: true; supabase: ClienteServidor } | { ok: false; error: string };

/** Comprueba sesión y propiedad del barco (armador o admin de plataforma). */
async function autorizarBarco(barcoId: string): Promise<Autorizacion> {
  const contexto = await obtenerContextoSesion();
  if (!contexto) return { ok: false, error: 'Sesión no válida.' };

  const supabase = await createClient();
  const { data: barco, error } = await supabase
    .from('barcos')
    .select('id, empresa_id')
    .eq('id', barcoId)
    .maybeSingle();

  if (error) return { ok: false, error: error.message };
  if (!barco) return { ok: false, error: 'No tienes acceso a este barco.' };

  const esArmador = barco.empresa_id
    ? contexto.membresias.some((m) => m.empresaId === barco.empresa_id)
    : false;
  if (!esArmador && !contexto.esAdminPlataforma) {
    return { ok: false, error: 'Solo el armador puede editar la ficha de este barco.' };
  }

  return { ok: true, supabase };
}

function revalidarBarco(): void {
  revalidatePath('/dashboard/boats');
  revalidatePath('/dashboard/calendar');
}

/** Guarda la ficha técnica extendida (0048). */
export async function guardarFichaBarco(
  input: FichaBarcoInput
): Promise<ResultadoAccion<{ barcoId: string }>> {
  const parsed = fichaBarcoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };

  const auth = await autorizarBarco(parsed.data.barcoId);
  if (!auth.ok) return { ok: false, error: auth.error };

  const { error } = await auth.supabase
    .from('barcos')
    .update({ ficha_extendida: fichaAJson(parsed.data) })
    .eq('id', parsed.data.barcoId);

  if (error) return { ok: false, error: error.message };

  revalidarBarco();
  return { ok: true, data: { barcoId: parsed.data.barcoId } };
}

/** Guarda el seguro privado del barco (0048). */
export async function guardarSeguroPrivado(
  input: SeguroPrivadoInput
): Promise<ResultadoAccion<{ barcoId: string }>> {
  const parsed = seguroPrivadoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };

  const auth = await autorizarBarco(parsed.data.barcoId);
  if (!auth.ok) return { ok: false, error: auth.error };

  const { error } = await auth.supabase
    .from('barcos')
    .update({ seguro_privado: seguroAJson(parsed.data) })
    .eq('id', parsed.data.barcoId);

  if (error) return { ok: false, error: error.message };

  revalidarBarco();
  return { ok: true, data: { barcoId: parsed.data.barcoId } };
}

/**
 * Guarda el punto de embarque del barco (0057): dirección, coordenadas
 * opcionales y enlace de Google Maps. Es lo que se pinta en el pase QR
 * (`/checkin/[token]`) con el mapa embebido y el botón «Abrir en Google Maps».
 */
export async function guardarPuntoEmbarque(
  input: PuntoEmbarqueInput
): Promise<ResultadoAccion<{ barcoId: string }>> {
  const parsed = puntoEmbarqueSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };

  const auth = await autorizarBarco(parsed.data.barcoId);
  if (!auth.ok) return { ok: false, error: auth.error };

  const { error } = await auth.supabase
    .from('barcos')
    .update(puntoEmbarqueAColumnas(parsed.data))
    .eq('id', parsed.data.barcoId);

  if (error) return { ok: false, error: error.message };

  // El pase `/checkin/[token]` es `force-dynamic`: se refresca solo en cada visita.
  revalidarBarco();
  return { ok: true, data: { barcoId: parsed.data.barcoId } };
}
