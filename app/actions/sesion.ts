'use server';

import { cookies, headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { resolverContextoSesion } from '@/utils/sesion-servidor';
import {
  CABECERA_RUTA,
  COOKIE_EMPRESA_ACTIVA,
  esModoFlotaGlobal,
  puedeVerFichaVip,
  puedeVerWhatsapp,
  resolverAccesoRuta,
  type AccesoVisibilidadFlota,
  type ContextoSesion,
  type NivelAgente,
} from '@/utils/sesion';

const uuidSchema = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    'Identificador de empresa inválido'
  );

/**
 * Contexto de sesión **sin `cache()` de React**.
 *
 * Es la variante que invocan las Server Actions y mutaciones (también las de
 * `/dashboard/finanzas`, `app/actions/finanzas.ts` y cualquier componente
 * `"use client"`): `cache()` solo es válido dentro de un render de servidor y,
 * fuera de él (una Server Action lanzada desde el cliente), lanza el
 * `Minified React error #441`.
 *
 * No hay variante memoizada: `resolverContextoSesion()` de
 * `@/utils/sesion-servidor` es la única implementación y tampoco usa `cache()`
 * de React. Los Server Components (`layout.tsx` / `page.tsx`) la importan
 * directamente de `@/utils/sesion-servidor`.
 */
export async function obtenerContextoSesion(): Promise<ContextoSesion | null> {
  return resolverContextoSesion();
}

/**
 * Cambia la empresa activa del dashboard (cookie `empresa_activa_id`).
 * Solo se acepta una empresa donde el usuario tenga membresía activa.
 */
export async function cambiarEmpresaActiva(
  empresaId: string
): Promise<{ ok: true; empresaId: string } | { ok: false; error: string }> {
  const parsed = uuidSchema.safeParse(empresaId);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues.map((i) => i.message).join(' · ') };
  }

  const contexto = await obtenerContextoSesion();
  if (!contexto) return { ok: false, error: 'Sesión no válida.' };

  const membresia = contexto.membresias.find((m) => m.empresaId === parsed.data);
  if (!membresia) {
    return { ok: false, error: 'No tienes acceso a esa empresa.' };
  }

  const cookieStore = await cookies();
  cookieStore.set(COOKIE_EMPRESA_ACTIVA, membresia.empresaId, {
    path: '/',
    maxAge: 60 * 60 * 24 * 90,
    sameSite: 'lax',
    httpOnly: true,
  });

  revalidatePath('/dashboard', 'layout');

  return { ok: true, empresaId: membresia.empresaId };
}

/* =============================================================================
 * GUARD DE RUTAS POR ROL EN SERVIDOR (v3 §3.2–§3.3)
 * ============================================================================= */

/**
 * Verifica si el rol activo puede abrir `ruta` y redirige si no.
 *
 * - Sin sesión → `/login`.
 * - Capitán / tripulación sin permiso financiero → `/dashboard/capitan`.
 * - Agencia sin flota → fuera de flota, tarifas, trabajadores, acuerdos y capitán.
 * - Armador sin agencia → fuera de leads y productos; desde la migración `0049`
 *   sí entra en Clientes, Propuestas y Reservas en modo flota global (solo lectura
 *   en Clientes).
 *
 * Se usa en los `layout.tsx` de los segmentos protegidos y queda disponible para
 * cualquier página de servidor nueva.
 *
 * ⚠️ Solo para **Server Components** (`layout.tsx` / `page.tsx`): lee el
 * contexto con `resolverContextoSesion()` (sin `cache()` de React) y usa
 * `redirect()` de `next/navigation`, así que nunca debe invocarse desde una
 * Server Action ni desde un componente `"use client"`.
 */
export async function verificarAccesoRuta(ruta: string): Promise<void> {
  const contexto = await resolverContextoSesion();
  if (!contexto) redirect('/login');

  const acceso = resolverAccesoRuta(contexto, ruta);
  if (!acceso.permitido) redirect(acceso.destino);
}

/**
 * Guard de la ruta **actual**. `proxy.ts` copia `request.nextUrl.pathname` en la
 * cabecera `x-pathname`, de modo que el layout del dashboard —que no recibe el
 * pathname— puede bloquear el acceso directo por URL a pantallas de otro rol.
 *
 * Devuelve el contexto ya resuelto para no repetir las RPC de sesión.
 *
 * ⚠️ Solo para **Server Components** (`app/dashboard/layout.tsx`): lee el
 * contexto con `resolverContextoSesion()` (sin `cache()` de React) y usa
 * `redirect()`, así que nunca debe invocarse desde una Server Action ni desde
 * un componente `"use client"`.
 */
export async function obtenerContextoConGuard(): Promise<ContextoSesion> {
  const contexto = await resolverContextoSesion();
  if (!contexto) redirect('/login');

  const ruta = (await headers()).get(CABECERA_RUTA);
  if (ruta) {
    const acceso = resolverAccesoRuta(contexto, ruta);
    if (!acceso.permitido) redirect(acceso.destino);
  }

  return contexto;
}

/**
 * Acceso a la ficha PDF white-label VIP (Brief v1.0): agencia `vip` o admin.
 *
 * La usa la pantalla de Propuestas para mostrar u ocultar el botón «Ficha PDF
 * white-label». La barrera real está en la página `/dashboard/boats/[id]/ficha-vip`
 * (servidor) y en `resolverAccesoRuta`; esto solo evita pintar un botón que
 * llevaría a una redirección.
 */
export async function obtenerAccesoFichaVip(): Promise<{
  puedeVer: boolean;
  nivelAgente: NivelAgente;
  esAdmin: boolean;
}> {
  const contexto = await obtenerContextoSesion();
  if (!contexto) return { puedeVer: false, nivelAgente: 'simple', esAdmin: false };

  return {
    puedeVer: puedeVerFichaVip(contexto),
    nivelAgente: contexto.nivelAgente,
    esAdmin: contexto.esAdminPlataforma,
  };
}

/**
 * Acceso al chat de WhatsApp dentro de Propuestas (Joel VIP, Marc y admin).
 *
 * Mismo permiso que la bandeja (`puedeVerWhatsapp`). La pantalla de Propuestas
 * lo usa para ocultar el botón de chat al agente simple; las Server Actions de
 * `whatsapp-inbox.ts` vuelven a validarlo del lado servidor.
 */
export async function obtenerAccesoWhatsapp(): Promise<{
  puedeVer: boolean;
  empresaId: string | null;
}> {
  const contexto = await obtenerContextoSesion();
  if (!contexto || !puedeVerWhatsapp(contexto)) {
    return { puedeVer: false, empresaId: null };
  }
  return { puedeVer: true, empresaId: contexto.empresaActivaId };
}

/**
 * Acceso a la vista global de flota (migración `0049`): armador puro o admin.
 *
 * Clientes, Propuestas y Reservas lo usan para listar todo lo que cuelga de la
 * flota, etiquetar el origen (Directo vs. agencia colaboradora) y, en Clientes,
 * ocultar el alta y la edición al armador (`crearCliente` sigue exigiendo
 * agencia en servidor).
 */
export async function obtenerAccesoVisibilidadFlota(): Promise<AccesoVisibilidadFlota> {
  const contexto = await obtenerContextoSesion();
  if (!contexto) {
    return { modoFlota: false, soloLectura: false, empresasPropias: [], empresaActivaId: null };
  }

  const modoFlota = esModoFlotaGlobal(contexto);

  return {
    modoFlota,
    soloLectura: modoFlota && !contexto.esAdminPlataforma,
    empresasPropias: contexto.membresias.map((m) => m.empresaId),
    empresaActivaId: contexto.empresaActivaId,
  };
}
