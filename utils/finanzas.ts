/**
 * Catálogos y tipos compartidos de las finanzas corporativas del armador
 * (THE TRIBE Bloque C, migración `0037`).
 *
 * Viven fuera de `app/actions/finanzas.ts` porque un módulo `"use server"` solo
 * puede exportar funciones asíncronas: Next.js compilaba estas constantes como
 * *server references* (también en el chunk de servidor) y la pantalla
 * `"use client"` de `/dashboard/finanzas` reventaba al ejecutar
 * `CATEGORIAS_GASTO.map(...)` durante el render → `Minified React error #441`.
 * Ver Bloque 0059 en `CONTEXT.md`.
 */

/** Categorías admitidas en `gastos_empresa.categoria`. */
export const CATEGORIAS_GASTO = [
  'combustible',
  'amarre',
  'mantenimiento',
  'seguro',
  'limpieza',
  'provisiones',
  'licencias',
  'marketing',
  'otros',
] as const;

export type CategoriaGasto = (typeof CATEGORIAS_GASTO)[number];

/** Tipos admitidos en `pagos_empleados.tipo`. */
export const TIPOS_PAGO_EMPLEADO = [
  'nómina',
  'complemento',
  'bono',
  'reembolso',
  'otro',
] as const;

export type TipoPagoEmpleado = (typeof TIPOS_PAGO_EMPLEADO)[number];

/** Estados del ciclo de vida de un pago a empleado. */
export const ESTADO_PAGO_EMPLEADO = ['pendiente', 'pagado', 'cancelado'] as const;

export type EstadoPagoEmpleado = (typeof ESTADO_PAGO_EMPLEADO)[number];
