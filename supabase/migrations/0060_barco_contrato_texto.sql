-- 0060 · Contrato legal propio de cada barco
-- ---------------------------------------------------------------------------
-- Hasta ahora el contrato que firma el cliente a nombre del capitán salía de
-- un único texto por armador (`config_armador.plantilla_contrato`, 0038). La
-- flota real de THE TRIBE tiene un contrato por embarcación (nombre del barco,
-- matrícula, capacidad máxima y puerto base cambian en cada uno), así que el
-- texto se guarda en el propio barco.
--
-- Qué añade (100 % aditivo: no toca RLS, funciones ni otras tablas):
--   * `barcos.contrato_texto` → texto del contrato de esa embarcación. Si está
--     vacío, la resolución cae a `config_armador.plantilla_contrato` del
--     armador dueño del barco (`utils/contrato-capitan.ts`).
--
-- El contenido legal se carga por SQL (no vive en el repositorio).
-- ---------------------------------------------------------------------------

ALTER TABLE public.barcos
  ADD COLUMN IF NOT EXISTS contrato_texto text;

COMMENT ON COLUMN public.barcos.contrato_texto IS
  'Texto del contrato de alquiler con patrón propio de esta embarcación. Si está vacío se usa config_armador.plantilla_contrato del armador.';
