'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/utils/server';
import { obtenerContextoSesion } from '@/app/actions/sesion';
import {
  ERROR_PUESTO_SIN_PERMISO,
  contextoPuedeMutarFinanzas,
  tieneTipo,
} from '@/utils/sesion';
import { calculateFinalPrice } from '@/utils/pricing';
import type { ResultadoAccion } from '@/utils/operacion';

/**
 * Tarifas por barco (v3 §5): edición rápida de precio base y descuento.
 *
 * En `temporadas` solo existen Alta y Baja (migración `0056`); cada tarifa
 * combina barco + temporada + duración + ruta y su precio final se calcula con
 * `calculateFinalPrice` (`price - price × discount_pct / 100`). Las tarifas son
 * dato comercial del armador, así que la acción exige empresa armadora activa
 * (o admin de plataforma) y puesto con permiso financiero.
 */

const uuidSchema = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    'Identificador de tarifa inválido'
  );

const PRECIO_MAXIMO = 1_000_000;

const actualizarTarifaSchema = z.object({
  tarifaId: uuidSchema,
  precioBase: z
    .number()
    .finite('El precio base no es válido')
    .min(0, 'El precio base no puede ser negativo')
    .max(PRECIO_MAXIMO, 'El precio base está fuera de rango'),
  descuento: z
    .number()
    .finite('El descuento no es válido')
    .min(0, 'El descuento no puede ser negativo')
    .max(100, 'El descuento no puede superar el 100 %'),
  // Opcional: el precio final que teclea el armador. Si no coincide con
  // base − descuento, se recalcula el descuento para cuadrarlo.
  precioFinal: z
    .number()
    .finite('El precio final no es válido')
    .min(0, 'El precio final no puede ser negativo')
    .max(PRECIO_MAXIMO, 'El precio final está fuera de rango')
    .optional(),
});

export type ActualizarTarifaInput = z.input<typeof actualizarTarifaSchema>;

export type TarifaActualizada = {
  tarifaId: string;
  precioBase: number;
  descuento: number;
  precioFinal: number;
};

function zodMessage(error: z.ZodError): string {
  return error.issues.map((issue) => issue.message).join(' · ');
}

function redondear2(valor: number): number {
  return Math.round(valor * 100) / 100;
}

/** Actualiza precio base y descuento de una tarifa del armador activo. */
export async function actualizarTarifa(
  input: ActualizarTarifaInput
): Promise<ResultadoAccion<TarifaActualizada>> {
  const parsed = actualizarTarifaSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: zodMessage(parsed.error) };

  const contexto = await obtenerContextoSesion();
  if (!contexto) return { ok: false, error: 'Sesión no válida.' };

  const empresa = contexto.empresaActiva;
  const esAdmin = contexto.esAdminPlataforma;
  if (!esAdmin && (!empresa || !tieneTipo(empresa, 'armador'))) {
    return { ok: false, error: 'Solo el armador puede editar las tarifas de sus barcos.' };
  }
  if (!contextoPuedeMutarFinanzas(contexto)) {
    return { ok: false, error: ERROR_PUESTO_SIN_PERMISO };
  }

  const { tarifaId, descuento: descuentoPedido, precioFinal: precioFinalPedido } = parsed.data;

  const precioBase = redondear2(parsed.data.precioBase);
  const descuentoBase = redondear2(descuentoPedido);

  // El precio final manda si se envía: se ajusta el descuento para que la
  // tarifa guardada (base × (1 − descuento)) dé exactamente ese importe.
  let descuento = descuentoBase;
  if (precioFinalPedido !== undefined) {
    const finalObjetivo = redondear2(precioFinalPedido);
    const finalConDescuento = redondear2(calculateFinalPrice(precioBase, descuentoBase));
    if (Math.abs(finalObjetivo - finalConDescuento) > 0.005) {
      if (precioBase <= 0) {
        if (finalObjetivo > 0) {
          return { ok: false, error: 'Con precio base 0 el precio final debe ser 0.' };
        }
        descuento = 0;
      } else if (finalObjetivo > precioBase) {
        return { ok: false, error: 'El precio final no puede superar al precio base.' };
      } else {
        descuento = Math.min(
          100,
          Math.max(0, redondear2(((precioBase - finalObjetivo) / precioBase) * 100))
        );
      }
    }
  }

  const supabase = await createClient();

  // La RLS ya limita a los barcos del armador activo; se comprueba además la
  // pertenencia para devolver un mensaje claro si se intenta tocar otra tarifa.
  const { data: tarifa, error: errorLectura } = await supabase
    .from('tarifas')
    .select('id, barco_id, barcos (empresa_id)')
    .eq('id', tarifaId)
    .maybeSingle();

  if (errorLectura) return { ok: false, error: errorLectura.message };
  if (!tarifa) return { ok: false, error: 'La tarifa no existe o no tienes acceso a ella.' };

  const empresaDuenia = tarifa.barcos?.empresa_id ?? null;
  if (!esAdmin && empresaDuenia !== (empresa?.empresaId ?? null)) {
    return { ok: false, error: 'Solo el armador del barco puede editar sus tarifas.' };
  }

  const { data: actualizada, error: errorGuardado } = await supabase
    .from('tarifas')
    .update({ price: precioBase, discount_pct: descuento })
    .eq('id', tarifaId)
    .select('id, price, discount_pct')
    .single();

  if (errorGuardado) return { ok: false, error: errorGuardado.message };
  if (!actualizada) return { ok: false, error: 'No se pudo guardar la tarifa.' };

  const precioBaseGuardado = Number(actualizada.price);
  const descuentoGuardado = Number(actualizada.discount_pct ?? 0);

  revalidatePath('/dashboard/rates');
  revalidatePath('/dashboard/proposals');

  return {
    ok: true,
    data: {
      tarifaId: actualizada.id,
      precioBase: precioBaseGuardado,
      descuento: descuentoGuardado,
      precioFinal: redondear2(calculateFinalPrice(precioBaseGuardado, descuentoGuardado)),
    },
  };
}
