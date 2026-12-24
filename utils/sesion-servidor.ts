import 'server-only';

import { cookies } from 'next/headers';
import { createClient } from '@/utils/server';
import {
  COOKIE_EMPRESA_ACTIVA,
  ordenarMembresias,
  type ContextoSesion,
  type MembresiaEmpresa,
  type NivelAgente,
  type TipoEmpresa,
} from '@/utils/sesion';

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
 *
 * ⚠️ **Única implementación y sin `cache()` de React** (Bloque 0059): la
 * invocan los Server Components (`layout.tsx` / `page.tsx`), las Server Actions
 * y mutaciones (incluidas las de `/dashboard/finanzas`), los Route Handlers y
 * cualquier componente `"use client"`. `cache()` de React quedó descartado en
 * esta ruta: ataba la lectura a un render de servidor y quedaba a un paso de
 * reproducir el `Minified React error #441`.
 */
export async function resolverContextoSesion(): Promise<ContextoSesion | null> {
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


