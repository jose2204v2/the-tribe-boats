-- 0057 · Punto de embarque por barco (dirección + mapa)
-- ---------------------------------------------------------------------------
-- El pase de embarque público (`/checkin/[token]`) y la ficha del barco
-- necesitan saber DÓNDE se sube el cliente: dirección legible, coordenadas
-- opcionales y un enlace de Google Maps para abrir la ruta en el móvil.
--
-- Qué añade (100 % aditivo: no toca políticas RLS, funciones ni datos):
--   * `barcos.embarque_direccion` → texto para el pase ("Club Nàutic Sant
--     Antoni de Portmany, Passeig de la Badia, 07820 Sant Antoni...").
--   * `barcos.embarque_lat` / `embarque_lng` → coordenadas opcionales; si
--     existen mandan sobre la dirección al pintar el mapa embebido.
--   * `barcos.embarque_maps_url` → enlace corto/completo de Google Maps para el
--     botón «Abrir en Google Maps».
--
-- Valor por defecto del punto de embarque de la flota THE TRIBE: Club Nàutic
-- Sant Antoni de Portmany (coordenadas resueltas desde el enlace corto
-- `https://goo.gl/maps/NfNm4ucHppsgsBD4A` que usa la operación diaria).
-- Solo se rellenan los barcos activos de THE TRIBE que aún no tengan dirección,
-- de modo que volver a ejecutar la migración no pisa lo editado a mano.
-- ---------------------------------------------------------------------------

ALTER TABLE public.barcos
  ADD COLUMN IF NOT EXISTS embarque_direccion text,
  ADD COLUMN IF NOT EXISTS embarque_lat double precision,
  ADD COLUMN IF NOT EXISTS embarque_lng double precision,
  ADD COLUMN IF NOT EXISTS embarque_maps_url text;

ALTER TABLE public.barcos
  DROP CONSTRAINT IF EXISTS barcos_embarque_coords_check;

ALTER TABLE public.barcos
  ADD CONSTRAINT barcos_embarque_coords_check
  CHECK (
    (embarque_lat IS NULL OR (embarque_lat >= -90 AND embarque_lat <= 90))
    AND (embarque_lng IS NULL OR (embarque_lng >= -180 AND embarque_lng <= 180))
  );

COMMENT ON COLUMN public.barcos.embarque_direccion IS
  'Dirección del punto de embarque que se muestra en el pase QR (/checkin/[token]).';
COMMENT ON COLUMN public.barcos.embarque_lat IS
  'Latitud opcional del punto de embarque; si existe manda sobre la dirección en el mapa.';
COMMENT ON COLUMN public.barcos.embarque_lng IS
  'Longitud opcional del punto de embarque; si existe manda sobre la dirección en el mapa.';
COMMENT ON COLUMN public.barcos.embarque_maps_url IS
  'Enlace de Google Maps del punto de embarque para el botón «Abrir en Google Maps».';

UPDATE public.barcos
   SET embarque_direccion = 'Club Nàutic Sant Antoni de Portmany, Passeig de la Badia, 07820 Sant Antoni de Portmany, Illes Balears',
       embarque_lat = 38.978441,
       embarque_lng = 1.3018617,
       embarque_maps_url = 'https://goo.gl/maps/NfNm4ucHppsgsBD4A'
 WHERE empresa_id = '630559ef-ff21-412a-b7ee-31843ce1afb5'
   AND activo IS TRUE
   AND embarque_direccion IS NULL;
