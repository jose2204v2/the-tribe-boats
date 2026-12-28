-- 0056 · Temporadas solo Alta y Baja
-- ---------------------------------------------------------------------------
-- Deja `public.temporadas` con exactamente dos filas —Alta y Baja— y reasigna
-- las tarifas de las temporadas antiguas (Media, Baja 1, Baja 2…) sin violar
-- la clave única `rates_unique_key (barco_id, temporada_id, duracion_horas, route)`.
--
-- Criterio cuando dos temporadas antiguas caen en el mismo destino:
--   1.º se conservan las tarifas de Baja 1 / Baja 2 (precio de temporada baja),
--   2.º las de Media,
--   3.º el resto.
-- Si el destino ya tenía tarifa para ese barco, duración y ruta, la fila
-- sobrante se elimina (la FK `rates_season_id_fkey` es ON DELETE CASCADE).
--
-- Fechas anuales que usa `utils/pricing.ts` (comparación por día/mes, así que
-- valen para cualquier año):
--   Alta → 01-06 a 30-09 · Baja → 01-10 a 31-05 (cruza el cambio de año).
-- ---------------------------------------------------------------------------

do $$
declare
  v_alta uuid;
  v_baja uuid;
begin
  -- 1. Temporada Alta canónica (reutiliza la existente si la hay).
  select t.id
    into v_alta
    from public.temporadas t
   where lower(t.name) = 'alta'
   order by t.created_at
   limit 1;

  if v_alta is null then
    insert into public.temporadas (name, start_date, end_date)
    values ('Alta', date '2027-06-01', date '2027-09-30')
    returning id into v_alta;
  end if;

  -- 2. Temporada Baja canónica (reutiliza «Baja» o «Baja 1»).
  select t.id
    into v_baja
    from public.temporadas t
   where lower(t.name) in ('baja', 'baja 1')
   order by case when lower(t.name) = 'baja' then 0 else 1 end, t.created_at
   limit 1;

  if v_baja is null then
    insert into public.temporadas (name, start_date, end_date)
    values ('Baja', date '2026-10-01', date '2027-05-31')
    returning id into v_baja;
  end if;

  if v_alta = v_baja then
    raise exception '0056: Alta y Baja no pueden compartir identificador';
  end if;

  update public.temporadas
     set name = 'Alta',
         start_date = date '2027-06-01',
         end_date = date '2027-09-30'
   where id = v_alta;

  update public.temporadas
     set name = 'Baja',
         start_date = date '2026-10-01',
         end_date = date '2027-05-31'
   where id = v_baja;

  -- 3. Descarta tarifas sobrantes de temporadas antiguas: duplicados dentro del
  --    mismo destino o que chocan con una tarifa ya existente en el destino.
  with origen as (
    select
      f.id,
      f.barco_id,
      f.duracion_horas,
      f.route,
      case when lower(t.name) = 'alta' then v_alta else v_baja end as destino_id,
      row_number() over (
        partition by
          f.barco_id,
          f.duracion_horas,
          f.route,
          case when lower(t.name) = 'alta' then v_alta else v_baja end
        order by
          case
            when lower(t.name) in ('baja 1', 'baja 2') then 0
            when lower(t.name) = 'media' then 1
            else 2
          end,
          f.created_at,
          f.id
      ) as rn
    from public.tarifas f
    join public.temporadas t on t.id = f.temporada_id
    where f.temporada_id not in (v_alta, v_baja)
  )
  delete from public.tarifas f
   using origen o
   where f.id = o.id
     and (
       o.rn > 1
       or exists (
         select 1
           from public.tarifas d
          where d.temporada_id = o.destino_id
            and d.barco_id is not distinct from o.barco_id
            and d.duracion_horas = o.duracion_horas
            and d.route = o.route
       )
     );

  -- 4. Las tarifas supervivientes pasan a su temporada canónica (Alta o Baja).
  with origen as (
    select
      f.id,
      f.barco_id,
      f.duracion_horas,
      f.route,
      case when lower(t.name) = 'alta' then v_alta else v_baja end as destino_id,
      row_number() over (
        partition by
          f.barco_id,
          f.duracion_horas,
          f.route,
          case when lower(t.name) = 'alta' then v_alta else v_baja end
        order by
          case
            when lower(t.name) in ('baja 1', 'baja 2') then 0
            when lower(t.name) = 'media' then 1
            else 2
          end,
          f.created_at,
          f.id
      ) as rn
    from public.tarifas f
    join public.temporadas t on t.id = f.temporada_id
    where f.temporada_id not in (v_alta, v_baja)
  )
  update public.tarifas f
     set temporada_id = o.destino_id
    from origen o
   where f.id = o.id
     and o.rn = 1
     and not exists (
       select 1
         from public.tarifas d
        where d.temporada_id = o.destino_id
          and d.barco_id is not distinct from o.barco_id
          and d.duracion_horas = o.duracion_horas
          and d.route = o.route
     );

  -- 5. Tarifas sin temporada (hoy no hay ninguna): se asignan a Baja si no
  --    chocan con una tarifa existente de esa temporada.
  update public.tarifas f
     set temporada_id = v_baja
   where f.temporada_id is null
     and not exists (
       select 1
         from public.tarifas d
        where d.temporada_id = v_baja
          and d.barco_id is not distinct from f.barco_id
          and d.duracion_horas = f.duracion_horas
          and d.route = f.route
     );

  -- 6. Solo quedan Alta y Baja (Media, Baja 2 y duplicados desaparecen).
  delete from public.temporadas
   where id not in (v_alta, v_baja);
end $$;
