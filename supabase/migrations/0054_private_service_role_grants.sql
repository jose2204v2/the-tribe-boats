-- 0054 · `service_role` necesita USAGE en el esquema `private`
--
-- Contexto: el alta manual de reservas (`crearReservaManual`) y el importador
-- histórico escriben en `public.reservas` con `createAdminClient()` (service
-- role) tras validar el permiso en servidor. Sobre `reservas` cuelgan tres
-- triggers AFTER; `trg_checklist_sync_reserva` ejecuta
-- `private.fn_sync_checklist_reserva()`, que NO es SECURITY DEFINER y llama
-- dentro a `private.sincronizar_checklist_reserva(NEW.id)`. Como `service_role`
-- no tenía USAGE sobre el esquema `private`, toda alta con service role fallaba
-- con `42501` («permission denied for schema private») y la acción lo traducía
-- a «No tienes permiso para escribir reservas en esa flota.».
--
-- Fix: conceder USAGE del esquema `private` a `service_role` (rol solo de
-- servidor, con BYPASSRLS; nunca se expone al navegador). `authenticated` ya
-- lo tenía.

GRANT USAGE ON SCHEMA private TO service_role;

-- EXECUTE explícito para las funciones de trigger que invoca la service role
-- (las SECURITY DEFINER se ejecutan como su dueño, pero se listan para dejar
-- el contrato claro y no depender de privilegios por defecto).
GRANT EXECUTE ON FUNCTION private.fn_sync_checklist_reserva() TO service_role;
GRANT EXECUTE ON FUNCTION private.fn_movimiento_historial() TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_registrar_auditoria() TO service_role;

COMMENT ON FUNCTION private.fn_sync_checklist_reserva() IS
  'Sincroniza checklist_reserva desde reservas/tripulación/extras. Ignora las reservas históricas (es_historica = true, 0052). Requiere USAGE en el esquema private para service_role (0054).';
