-- 0055 · Fix de los guards `es_historica` en las funciones de trigger multi-tabla
--
-- La 0052 añadió en `private.fn_movimiento_historial()` y
-- `private.fn_sync_checklist_reserva()` el guard
--
--     if tg_table_name = 'reservas' and coalesce(new.es_historica, false) then
--
-- Ambas funciones son **multi-tabla**:
--   * `fn_movimiento_historial()` → triggers en `reservas`, `pagos`,
--     `comisiones` y `comision_abonos`.
--   * `fn_sync_checklist_reserva()` → triggers en `reservas` y `lineas_reserva`.
--
-- En PL/pgSQL el acceso `new.es_historica` se compila contra el tipo de registro
-- de la tabla que dispara el trigger, así que en `pagos`, `comisiones`,
-- `comision_abonos` y `lineas_reserva` (que no tienen esa columna) la sentencia
-- aborta con `42703 record "new" has no field "es_historica"` y **rompe el
-- INSERT/UPDATE completo**: cobrar depósitos/saldos, crear comisiones, registrar
-- abonos y añadir extras a una reserva fallaban.
--
-- Fix: leer la columna de forma segura con `to_jsonb(new) ->> 'es_historica'`,
-- que funciona para cualquier tabla y mantiene el mismo comportamiento
-- (las reservas históricas siguen sin generar historial, avisos ni checklist).

CREATE OR REPLACE FUNCTION private.fn_movimiento_historial()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_agencia uuid; v_armador uuid; v_capitan uuid;
  v_reserva uuid; v_propuesta uuid; v_cat text; v_tit text; v_det text; v_imp numeric;
  v_actor text;
begin
  if tg_op = 'DELETE' then
    return old;
  end if;

  -- 0052 · Reserva histórica (importador 0051): no genera historial ni avisos.
  -- 0055 · `new.es_historica` solo existe en `reservas`: se lee vía to_jsonb()
  -- para no romper los triggers de `pagos`, `comisiones` y `comision_abonos`.
  if tg_table_name = 'reservas'
     and coalesce((to_jsonb(new) ->> 'es_historica')::boolean, false) then
    return new;
  end if;

  v_actor := (select nullif(btrim(concat_ws(' ', u.first_name, u.last_name)), '')
                from public.usuarios u where u.id = private.mi_usuario_id());

  if tg_table_name = 'reservas' then
    v_reserva := new.id;
    v_propuesta := new.proposal_id;
    v_capitan := new.assigned_captain_id;
    select b.empresa_id into v_armador from public.barcos b where b.id = new.barco_id;
    select p.agencia_id into v_agencia from public.propuestas p where p.id = v_propuesta;
    if tg_op = 'INSERT' then
      v_cat := 'reserva'; v_tit := 'Reserva creada';
      v_det := 'Reserva para el ' || coalesce(new.fecha::text, '');
      v_imp := new.total_price;
    elsif coalesce(new.status::text, '') = 'cancelada'
          and coalesce(old.status::text, '') <> 'cancelada' then
      v_cat := 'cancelacion'; v_tit := 'Reserva cancelada';
      v_det := coalesce(new.motivo_cancelacion, 'Sin motivo registrado');
      v_imp := new.total_price;
    elsif coalesce(new.status::text, '') in ('en_curso', 'completada', 'pagada') then
      v_cat := 'reserva'; v_tit := 'Reserva ' || coalesce(new.status::text, 'actualizada');
      v_det := coalesce(new.clave_franja, '');
      v_imp := new.total_price;
    else
      return new;
    end if;
  elsif tg_table_name = 'pagos' then
    if tg_op <> 'INSERT' then return new; end if;
    v_reserva := new.reserva_id; v_imp := new.amount;
    select r.proposal_id, r.assigned_captain_id into v_propuesta, v_capitan
      from public.reservas r where r.id = new.reserva_id;
    select b.empresa_id into v_armador from public.barcos b
      where b.id = (select barco_id from public.reservas r where r.id = new.reserva_id);
    select p.agencia_id into v_agencia from public.propuestas p where p.id = v_propuesta;
    v_cat := 'pago';
    v_tit := 'Pago registrado · ' || coalesce(new.type::text, 'pago');
    v_det := 'Método: ' || coalesce(new.method::text, '') || ' · Estado: ' || coalesce(new.status::text, '');
  elsif tg_table_name = 'comisiones' then
    if tg_op = 'INSERT' then
      v_reserva := new.reserva_id; v_agencia := new.agency_id; v_armador := new.owner_id;
      v_imp := new.commission_amount;
    else
      v_reserva := coalesce(new.reserva_id, old.reserva_id);
      v_agencia := coalesce(new.agency_id, old.agency_id);
      v_armador := coalesce(new.owner_id, old.owner_id);
      v_imp := coalesce(new.commission_amount, old.commission_amount);
    end if;
    select r.proposal_id, r.assigned_captain_id into v_propuesta, v_capitan
      from public.reservas r where r.id = v_reserva;
    v_cat := 'comision';
    if tg_op = 'INSERT' then
      v_tit := 'Comisión generada'; v_det := 'Comisión pendiente de liquidar.';
    elsif coalesce(new.estado, '') = 'pagada' and coalesce(old.estado, '') <> 'pagada' then
      v_tit := 'Comisión liquidada'; v_det := 'Recibida por la agencia.';
    elsif coalesce(new.estado, '') = 'anulada' then
      v_cat := 'cancelacion'; v_tit := 'Comisión anulada'; v_det := 'Comisión anulada.';
    elsif coalesce(new.monto_pagado, 0) > coalesce(old.monto_pagado, 0) then
      v_tit := 'Abono de comisión';
      v_det := 'Pagado acumulado: ' || coalesce(new.monto_pagado, 0)::text || ' €';
    else
      return new;
    end if;
  elsif tg_table_name = 'comision_abonos' then
    if tg_op <> 'INSERT' then return new; end if;
    select c.reserva_id, c.agency_id, c.owner_id into v_reserva, v_agencia, v_armador
      from public.comisiones c where c.id = new.comision_id;
    select r.proposal_id, r.assigned_captain_id into v_propuesta, v_capitan
      from public.reservas r where r.id = v_reserva;
    v_cat := 'comision';
    v_tit := 'Abono de comisión ' || coalesce(new.rol_actor, '');
    v_det := coalesce(new.referencia, new.notas, 'Abono registrado.');
    v_imp := new.monto;
  else
    return new;
  end if;

  insert into public.movimientos_historial
    (reserva_id, propuesta_id, agencia_id, armador_id, capitan_id, categoria, titulo, detalle, importe, actor_nombre)
  values (v_reserva, v_propuesta, v_agencia, v_armador, v_capitan, v_cat, v_tit, v_det, v_imp, v_actor);
  perform private.arm_notificar_empresa(v_agencia, 'movimiento_historial', v_tit || coalesce(' · ' || v_det, ''), true);
  perform private.arm_notificar_empresa(v_armador, 'movimiento_historial', v_tit || coalesce(' · ' || v_det, ''), true);
  if v_capitan is not null and v_cat in ('reserva', 'pago', 'incidencia') then
    insert into public.notificaciones (usuario_id, type, content, is_read)
    values (v_capitan, 'movimiento_historial', v_tit, false);
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.fn_sync_checklist_reserva()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF TG_TABLE_NAME = 'reservas' THEN
            PERFORM private.sincronizar_checklist_reserva(OLD.id);
        ELSE
            PERFORM private.sincronizar_checklist_reserva(OLD.reserva_id);
        END IF;
        RETURN OLD;
    END IF;

    -- 0052 · Reserva histórica (importador 0051): sin checklist de preparación.
    -- 0055 · `new.es_historica` solo existe en `reservas` (el otro trigger de esta
    -- función cuelga de `lineas_reserva`): se lee vía to_jsonb().
    IF TG_TABLE_NAME = 'reservas'
       AND COALESCE((to_jsonb(NEW) ->> 'es_historica')::boolean, false) THEN
        RETURN NEW;
    END IF;

    IF TG_TABLE_NAME = 'reservas' THEN
        PERFORM private.sincronizar_checklist_reserva(NEW.id);
    ELSE
        PERFORM private.sincronizar_checklist_reserva(NEW.reserva_id);
    END IF;
    RETURN NEW;
END $function$;

COMMENT ON FUNCTION private.fn_movimiento_historial() IS
  'Registra movimientos_historial y avisos por cambios en reservas/pagos/comisiones/abonos. Ignora las reservas históricas (es_historica = true, 0052) leyendo la columna con to_jsonb (0055: seguro en tablas sin esa columna).';
COMMENT ON FUNCTION private.fn_sync_checklist_reserva() IS
  'Sincroniza checklist_reserva desde reservas y lineas_reserva. Ignora las reservas históricas (es_historica = true, 0052) leyendo la columna con to_jsonb (0055).';
