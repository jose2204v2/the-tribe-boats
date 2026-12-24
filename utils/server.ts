import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import type { Database } from '@/utils/database.types'

/**
 * Cliente de Supabase para Server Components, Server Actions y Route Handlers.
 *
 * Va **sin `cache()` de React**: este helper lo invocan Server Actions y
 * mutaciones (p. ej. `app/actions/finanzas.ts`, llamado desde el componente
 * `"use client"` de `/dashboard/finanzas`), donde `cache()` lanza el
 * `Minified React error #441` al ejecutarse fuera de un render de servidor.
 * Cada llamada lee `cookies()` y crea un cliente ligero; no hay caché entre
 * peticiones ni entre usuarios.
 */
export async function createClient() {
  const cookieStore = await cookies()

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {
            // Ignorar en Server Components
          }
        },
      },
    }
  )
}