-- 0053 · Multimoneda (EUR/USD/GBP), checkout del TBC de canal, QR inmediato en
--        alta manual, capitán en reservas y analíticas por año
-- =============================================================================
-- Cambios aditivos: columnas nuevas con defaults, constraints CHECK, un FK con
-- índice único parcial y actualización de tutoriales / analíticas. No toca RLS,
-- funciones ni triggers.

-- 1) Moneda en propuestas y reservas -----------------------------------------
-- EUR | USD | GBP (códigos ISO 4217). Se guarda en mayúsculas, se pasa a Stripe
-- en minúsculas (eur / usd / gbp). Default 'EUR' para no romper flujos actuales.

ALTER TABLE public.propuestas
  ADD COLUMN IF NOT EXISTS moneda text NOT NULL DEFAULT 'EUR';

ALTER TABLE public.propuestas
  DROP CONSTRAINT IF EXISTS propuestas_moneda_check;

ALTER TABLE public.propuestas
  ADD CONSTRAINT propuestas_moneda_check
  CHECK (moneda IN ('EUR','USD','GBP'));

COMMENT ON COLUMN public.propuestas.moneda IS
  'Moneda de la propuesta (EUR, USD, GBP). Se pasa a Stripe en minúsculas al crear el PaymentIntent.';

ALTER TABLE public.reservas
  ADD COLUMN IF NOT EXISTS moneda text NOT NULL DEFAULT 'EUR';

ALTER TABLE public.reservas
  DROP CONSTRAINT IF EXISTS reservas_moneda_check;

ALTER TABLE public.reservas
  ADD CONSTRAINT reservas_moneda_check
  CHECK (moneda IN ('EUR','USD','GBP'));

COMMENT ON COLUMN public.reservas.moneda IS
  'Moneda de la reserva (EUR, USD, GBP). Hereda de la propuesta o se elige en alta manual.';

-- 2) Nombre del capitán en reservas (para importador histórico y alta manual) ---
ALTER TABLE public.reservas
  ADD COLUMN IF NOT EXISTS capitan_nombre text;

COMMENT ON COLUMN public.reservas.capitan_nombre IS
  'Nombre del capitán (carga histórica desde PDF o alta manual). No es FK, texto libre.';

-- 3) Enlace propuesta ↔ reserva externa (checkout del TBC de canal) ------------
-- El webhook `POST /api/canales/reservas` con `estado: 'tbc'` crea (o reutiliza)
-- una propuesta enlazada a la reserva externa y devuelve `checkout_url` para que
-- el cliente pague en `/client/[propuestaId]`. El índice único parcial evita
-- duplicar propuestas si el canal reenvía el mismo TBC.
ALTER TABLE public.propuestas
  ADD COLUMN IF NOT EXISTS reserva_externa_id uuid
  REFERENCES public.reservas_externas(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.propuestas.reserva_externa_id IS
  '0053: reserva externa (webhook de canal) que originó la propuesta de checkout del TBC; se reutiliza mientras el TBC siga vivo.';

CREATE UNIQUE INDEX IF NOT EXISTS uq_propuestas_reserva_externa
  ON public.propuestas (reserva_externa_id)
  WHERE reserva_externa_id IS NOT NULL;

-- 4) Contrato firmado externamente (alta manual 2027) --------------------------
-- El alta manual con la casilla «Contrato ya firmado externamente» (activada por
-- defecto) inserta la fila de `reserva_contratos` con `firmado_externamente = true`
-- y el marcador `'firmado_externamente'` en `firma_datos`: así el gate del QR
-- (`existeContratoFirmado`) se abre al instante y el pase de embarque aparece.
ALTER TABLE public.reserva_contratos
  ADD COLUMN IF NOT EXISTS firmado_externamente boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.reserva_contratos.firmado_externamente IS
  '0053: contrato firmado fuera de la plataforma (alta manual); firma_datos guarda el marcador firmado_externamente.';

ALTER TABLE public.reserva_contratos
  DROP CONSTRAINT IF EXISTS reserva_contratos_firma_check;

ALTER TABLE public.reserva_contratos
  ADD CONSTRAINT reserva_contratos_firma_check CHECK (
    (firma_datos LIKE 'data:image/png;base64,%' AND char_length(firma_datos) <= 300000)
    OR (firmado_externamente AND firma_datos = 'firmado_externamente')
  );

-- 5) Índices útiles para analíticas por año y moneda ---------------------------
CREATE INDEX IF NOT EXISTS idx_reservas_moneda
  ON public.reservas (moneda);

CREATE INDEX IF NOT EXISTS idx_propuestas_moneda
  ON public.propuestas (moneda);

CREATE INDEX IF NOT EXISTS idx_reservas_es_historica_fecha
  ON public.reservas (fecha)
  WHERE es_historica = true;