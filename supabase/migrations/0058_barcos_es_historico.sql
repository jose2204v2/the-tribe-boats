-- 0058 · Marca de barco histórico (flota importada de los PDF 2023-2026)
-- ---------------------------------------------------------------------------
-- La importación recursiva de las 1.610 reservas históricas (2023-2026) dio de
-- alta 69 barcos que ya no están en la flota comercial: se insertaron con
-- `activo = false` para poder colgar de ellos las reservas antiguas. Sin una
-- marca explícita, esos barcos se colarían en el calendario, en el alta manual
-- de reservas, en las propuestas, en los acuerdos de agencia y en los canales.
--
-- Qué añade (100 % aditivo: no toca RLS, funciones ni otras tablas):
--   * `barcos.es_historico` (boolean NOT NULL DEFAULT false) → `true` solo en
--     los barcos creados automáticamente al importar. Las pantallas
--     comerciales filtran `.eq('es_historico', false)` y así los históricos
--     quedan fuera de la operación diaria sin borrar ni una reserva.
--
-- Idempotente: se puede volver a ejecutar sin efecto (ADD COLUMN IF NOT EXISTS
-- + UPDATE acotado por la descripción automática del importador).
-- ---------------------------------------------------------------------------

ALTER TABLE public.barcos
  ADD COLUMN IF NOT EXISTS es_historico boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.barcos.es_historico IS
  'Barco creado automaticamente al importar las reservas historicas en PDF (2023-2026). No forma parte de la flota comercial.';

-- Marca únicamente los barcos dados de alta por el importador, que llevan la
-- descripción automática «Barco historico: alta automatica al importar...».
UPDATE public.barcos
SET es_historico = true
WHERE activo = false
  AND empresa_id = '630559ef-ff21-412a-b7ee-31843ce1afb5'
  AND descripcion LIKE 'Barco historico:%';
