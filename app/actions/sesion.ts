'use server';

import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createClient } from '@/utils/server';
import {
  CABECERA_RUTA,
  COOKIE_EMPRESA_ACTIVA,
  esModoFlotaGlobal,
  ordenarMembresias,
  puedeVerFichaVip,
  puedeVerWhatsapp,
  resolverAccesoRuta,
  type AccesoVisibilidadFlota,
  type ContextoSesion,
  type MembresiaEmpresa,
  type NivelAgente,
  type TipoEmpresa,
} from '@/utils/sesion';

const uuidSchema = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    'Identificador de empresa inválido'
  );

/**
 * Contexto multiempresa del usuario autenticado (v3 §3.1–§3.3).
 *
 * - Llama siempre a `vincular_perfil()`: es idempotente, fusiona perfiles
 *   duplicados por email y crea el perfil si falta, así un `auth_id` mal
 *   enlazado no deja el menú sin empresa (migraciones 0014–0017).
 * - El contexto llega de la RPC `mi_contexto_empresas()` (SECURITY DEFINER), no
 *   de un embed de PostgREST: una sola llamada, sin depender del RLS de
 *   `empresas` y sin `data` vacío silencioso.
 * - La empresa activa vive en la cookie `empresa_activa_id`; si no existe o ya no
 *   es válida se usa la principal (agencia → armador → resto).
 */
async function resolverContextoSesion(): Promise<ContextoSesion | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  // 1. Auto-vinculación del perfil (idempotente).
  const { data: vinculado, error: errorVinculo } = await supabase.rpc('vincular_perfil');
  if (errorVinculo) {
    console.error('vincular_perfil:', errorVinculo.message);
  }
  const usuarioVinculado = typeof vinculado === 'string' ? vinculado : null;

  // 2. Contexto de empresas en una sola RPC.
  const { data: filasContexto, error: errorContexto } =
    await supabase.rpc('mi_contexto_empresas');
  if (errorContexto) {
    console.error('mi_contexto_empresas:', errorContexto.message);
  }

  const filas = filasContexto ?? [];
  const usuarioId = usuarioVinculado ?? filas[0]?.usuario_id ?? null;
  if (!usuarioId) return null;

  const { data: perfil } = await supabase
    .from('usuarios')
    .select('id, first_name, last_name, email, role, avatar_url, idioma')
    .eq('id', usuarioId)
    .maybeSingle();

  const membresias: MembresiaEmpresa[] = filas.flatMap((fila) => {
    if (!fila.empresa_id || !fila.empresa_nombre) return [];

    const permisos =
      fila.permisos && typeof fila.permisos === 'object' && !Array.isArray(fila.permisos)
        ? (fila.permisos as unknown as Record<string, boolean>)
        : {};

    return [
      {
        membresiaId: fila.membresia_id ?? '',
        empresaId: fila.empresa_id,
        empresaNombre: fila.empresa_nombre,
        tipos: (fila.tipos ?? []) as TipoEmpresa[],
        puesto: fila.puesto,
        permisos,
        activo: fila.activo ?? true,
        nivelAgente: (fila.nivel_agente === 'vip' ? 'vip' : 'simple') as NivelAgente,
      },
    ];
  });

  const ordenadas = ordenarMembresias(membresias);
  const cookieStore = await cookies();
  const empresaCookie = cookieStore.get(COOKIE_EMPRESA_ACTIVA)?.value ?? null;

  const empresaActiva =
    ordenadas.find((m) => m.empresaId === empresaCookie) ?? ordenadas[0] ?? null;

  const nombrePerfil = [perfil?.first_name, perfil?.last_name].filter(Boolean).join(' ');

  return {
    usuarioId,
    nombre: nombrePerfil || perfil?.email || user.email || 'Usuario',
    email: perfil?.email ?? user.email ?? null,
    rol: perfil?.role ?? 'cliente',
    esAdminPlataforma: perfil?.role === 'admin',
    avatarUrl: perfil?.avatar_url ?? null,
    idioma: (perfil?.idioma === 'en' ? 'en' : 'es') as 'es' | 'en',
    membresias: ordenadas,
    empresaActivaId: empresaActiva?.empresaId ?? null,
    empresaActiva,
    nivelAgente: empresaActiva?.nivelAgente ?? 'simple',
  };
}

/**
 * Contexto de sesión memoizado **por petición** con `cache()` de React: el
 * layout del dashboard, el `layout.tsx` del segmento y la propia página
 * comparten una sola llamada a `auth.getUser()`, `vincular_perfil()` y
 * `mi_contexto_empresas()` dentro del mismo render. Cada petición nueva vuelve
 * a resolverlo (no hay caché entre usuarios ni entre navegaciones).
 */
const contextoDeLaPeticion = cache(resolverContextoSesion);

export async function obtenerContextoSesion(): Promise<ContextoSesion | null> {
  return contextoDeLaPeticion();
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
 */
export async function verificarAccesoRuta(ruta: string): Promise<void> {
  const contexto = await obtenerContextoSesion();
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
 */
export async function obtenerContextoConGuard(): Promise<ContextoSesion> {
  const contexto = await obtenerContextoSesion();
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
