-- 0059 · Años con reservas (organización dinámica por años)
-- ---------------------------------------------------------------------------
-- `/dashboard/reservations` y `/dashboard/finanzas` organizan el trabajo por
-- años. Los selectores llevaban los años escritos a mano (2023–2027), así que
-- cada temporada nueva obligaba a tocar código. Esta función devuelve los años
-- que existen en `public.reservas` (separando histórico de operación) para que
-- `utils/anios-operativos.ts` construya la lista desde BD y le una siempre el
-- año calendario actual y el siguiente (2028, 2029… aparecen solos).
--
-- Qué añade (100 % aditivo: solo lectura, sin tocar datos ni RLS):
--   * `public.anios_reservas()` → (anio integer, es_historica boolean).
--
-- SECURITY INVOKER (por defecto): respeta la RLS de `reservas`, así que cada
-- empresa solo ve los años de las reservas que ya puede leer.
-- Idempotente: CREATE OR REPLACE.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.anios_reservas()
RETURNS TABLE (anio integer, es_historica boolean)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT (extract(year FROM r.fecha))::int AS anio,
         r.es_historica
  FROM public.reservas r
  WHERE r.fecha IS NOT NULL
  GROUP BY 1, 2
  ORDER BY 1;
$$;

COMMENT ON FUNCTION public.anios_reservas() IS
  'Años con reservas visibles (histórico y operación) para los selectores anuales dinámicos del dashboard.';

REVOKE ALL ON FUNCTION public.anios_reservas() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.anios_reservas() TO authenticated;

NOTIFY pgrst, 'reload schema';
