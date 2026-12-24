import { createServerClient } from '@supabase/ssr'
import { cache } from 'react'
import { cookies } from 'next/headers'
import type { Database } from '@/utils/database.types'

/**
 * Cliente de Supabase para Server Components / Server Actions.
 *
 * Va memoizado con `cache()` de React: dentro de la misma petición (layout del
 * dashboard + layout de segmento + página + acciones) se reutiliza una única
 * instancia y se lee `cookies()` una sola vez. No hay caché entre peticiones
 * ni entre usuarios.
 */
export const createClient = cache(async () => {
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
})