-- ============================================================================
-- Seed demo idempotente · flujo completo THE TRIBE
-- Proyecto Supabase: ima-club (yxlciorjqvbsfzbhtrkm) · v1 · 2026-12-16
-- ============================================================================
-- Deja datos demo completos y repetibles del flujo THE TRIBE:
--   flota + tarifas + extras + incluidos · config_armador + acuerdos ·
--   clientes, leads y embudo · propuesta enviada con TBC vivo (pagable y
--   firmable en /client/<id>) · reserva confirmada de MAÑANA con capitán,
--   marinero y checklist · reserva pagada · reserva pasada completada ·
--   líneas de reserva, pagos, comisiones + abonos, gastos, pagos de empleados,
--   historial (lo generan los triggers `trg_mov_*`) y bandeja WhatsApp VIP.
--
-- Cómo ejecutarlo:
--   · Supabase SQL Editor (rol postgres) pegando el archivo completo, o
--   · `supabase db execute --file scripts/seed-the-tribe-demo.sql`
--
-- Idempotencia: todos los INSERT usan UUIDs fijos + ON CONFLICT. Ejecutarlo
-- dos veces seguidas no duplica filas. Las fechas son relativas a CURRENT_DATE
-- y se refrescan en cada ejecución:
--   · mañana (CURRENT_DATE + 1)  reserva confirmada con tripulación + checklist
--   · dentro de 3 días           reserva pagada (propuesta aceptada, comisión cerrada)
--   · dentro de 7 días           propuesta ENVIADA con TBC vigente (portal pagable)
--   · hace 20 días               reserva completada (historial + cliente recurrente)
--
-- OJO: el TBC de la propuesta enviada se siembra con caducidad a 30 días para
-- que el enlace del portal siga siendo pagable durante toda la demo. En
-- producción el TBC caduca a los `config_armador.minutos_tbc` minutos.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0. Referencia de UUIDs fijos usados por este seed
-- ---------------------------------------------------------------------------
-- Empresas
--   THE TRIBE (Prueba)        1a67dda8-45ff-421b-a3c4-7943bda86113  (armador)
--   Agencia VIP Joel (Prueba) 7e2dfcbe-f098-4bc2-bf9c-cde9b7ee1118  (agencia vip)
--   Agencia Externa (Prueba)  25883973-0ac7-41cd-ad2f-761578757a0e  (agencia simple)
-- Usuarios
--   marc.prueba     efd232f0-9f53-4b10-a412-024de26254f8 (armador · creador)
--   capitan.prueba  8611327d-fe83-4d56-b7fb-fedbae1bfc5b (capitán)
--   marinero.prueba 81fd9506-8f15-47ca-a088-6b78e8e81804 (marinero)
--   joel.vip        34c34a03-2a00-4417-9dd9-eb98faeffd10 (coordinador VIP Joel)
--   agente.simple   45006a58-1c2b-4cd8-806d-ad429b541881 (comercial Externa)
-- Barcos          b0000001..b0000004  VanDutch 40 · Pardo 38 · Pershing 5X · Fjord 44
-- Extras          e0000001..e0000008  4 gratuitos + 4 de pago
-- Acuerdos        a0000001 (VIP Joel) · a0000002 (Externa)
-- Clientes        c0000001 (Alejandro Ruiz) · c0000002 (Sofía Lores) · c0000003 (Mark Jensen)
-- Leads           d0000001..d0000003
-- Propuestas      f0000001 (enviada) · f0000002 (pagada) · f0000003 (mañana) · f0000004 (pasada)
-- Reservas        de000001 (mañana) · de000002 (pagada) · de000003 (pasada)
-- Temporadas globales  aaaa..=Baja · cccc..=Alta (solo dos, migración 0056)
-- Franjas globales     736038d4-f697-43d7-a81b-4044f2265437 Full Day Mañana
--                      fea6bc0c-f025-4493-8a83-16fc6dc60e3b Full Day Tarde


-- ---------------------------------------------------------------------------
-- 1. Configuración del armador THE TRIBE
--    Obligatoria: `private.lineas_propuesta` falla si falta `pct_deposito`.
-- ---------------------------------------------------------------------------
insert into public.config_armador (empresa_id, pct_deposito, minutos_tbc, plantilla_contrato)
values (
  '1a67dda8-45ff-421b-a3c4-7943bda86113',
  30,
  60,
  $tpl$CONTRATO DE ALQUILER DE EMBARCACIÓN — THE TRIBE

Entre el Capitán asignado por THE TRIBE (en adelante, «el Capitán») y el titular abajo firmante (en adelante, «el Arrendatario»).

1. OBJETO. Alquiler de la embarcación indicada en la reserva para la fecha y franja contratadas, con tripulación profesional a bordo.

2. EL ARRENDATARIO se compromete a: (a) embarcar puntualmente en el puerto y hora indicados; (b) respetar las instrucciones del Capitán, que ostenta la autoridad final a bordo por motivos de seguridad; (c) cuidar la embarcación, su equipamiento y a los demás pasajeros; (d) no superar el número de personas declarado, incluyendo a los acompañantes relacionados en este contrato; (e) abonar el saldo pendiente el día del embarque.

3. SEGURIDAD. El Capitán puede modificar ruta, horarios o suspender la navegación por meteorología adversa o cualquier causa de seguridad. El incumplimiento de las normas de seguridad podrá suponer el desembarque inmediato sin derecho a reembolso.

4. RESPONSABILIDAD. El Arrendatario responde de los daños causados por él o por sus acompañantes, así como de la pérdida de equipamiento a bordo.

5. CANCELACIONES. Se aplicará la política de cancelación vigente del armador según los tramos publicados en la propuesta aceptada.

6. DATOS PERSONALES. Los datos de los pasajeros se tratan únicamente para la gestión de la salida y el cumplimiento legal (lista de pasajeros), conforme al RGPD.

Al firmar electrónicamente, el Arrendatario declara haber leído y aceptado estas condiciones y actuar en nombre propio y de los acompañantes declarados.$tpl$
)
on conflict (empresa_id) do update
  set pct_deposito = excluded.pct_deposito,
      minutos_tbc = excluded.minutos_tbc,
      plantilla_contrato = coalesce(
        nullif(public.config_armador.plantilla_contrato, ''),
        excluded.plantilla_contrato
      ),
      updated_at = now();

-- ---------------------------------------------------------------------------
-- 2. Flota de THE TRIBE (4 barcos, mezcla de modalidades de tarifa)
--    `ical_token` fijo y hexadecimal: el feed /api/canales/ical/<token>.ics
--    queda estable entre ejecuciones.
-- ---------------------------------------------------------------------------
insert into public.barcos (
  id, empresa_id, nombre, capacidad, precio_base, descripcion, activo,
  imagenes, experiencias, modalidad_tarifa, ical_token
)
values
  (
    'b0000001-0000-4000-8000-000000000001', '1a67dda8-45ff-421b-a3c4-7943bda86113',
    'VanDutch 40', 10, 1650, 'Lancha premium de 12 m con solárium de proa y plataforma de baño. Ideal para las calas de Formentera.', true,
    '{}'::text[],
    '[{"titulo":"Cala Saona al atardecer","descripcion":"Fondeo en aguas turquesa con cava de bienvenida y paddle surf."},{"titulo":"Día completo en Formentera","descripcion":"Ses Illetes, Espalmador y comida a bordo con patrón incluido."}]'::jsonb,
    'todo_incluido', 'c0ffee00c0ffee00c0ffee0000000001'
  ),
  (
    'b0000002-0000-4000-8000-000000000002', '1a67dda8-45ff-421b-a3c4-7943bda86113',
    'Pardo 38', 11, 1450, 'Walkaround italiano con hardtop, cocina exterior y una bañera amplia para grupos.', true,
    '{}'::text[],
    '[{"titulo":"Ruta secreta de poniente","descripcion":"Cala Comte, Cala Bassa y fondeo en Es Vedrà con el patrón de la casa."}]'::jsonb,
    'todo_incluido', 'c0ffee00c0ffee00c0ffee0000000002'
  ),
  (
    'b0000003-0000-4000-8000-000000000003', '1a67dda8-45ff-421b-a3c4-7943bda86113',
    'Pershing 5X', 8, 2200, 'Yate deportivo de 16 m con dos camarotes y velocidad de crucero para llegar a Ibiza city en minutos.', true,
    '{}'::text[],
    '[{"titulo":"Ibiza ciudad – Formentera en 8 h","descripcion":"Cruce rápido, baño en Espalmador y vuelta con el sol de frente."}]'::jsonb,
    'solo_barco', 'c0ffee00c0ffee00c0ffee0000000003'
  ),
  (
    'b0000004-0000-4000-8000-000000000004', '1a67dda8-45ff-421b-a3c4-7943bda86113',
    'Fjord 44', 12, 1850, 'Open de 13 m con T-top, mesa central y solárium gigante para grupos grandes.', true,
    '{}'::text[],
    '[{"titulo":"Sunset en Es Vedrà","descripcion":"Salida de tarde con fondeo frente al islote y DJ opcional a bordo."}]'::jsonb,
    'solo_barco', 'c0ffee00c0ffee00c0ffee0000000004'
  )
on conflict (id) do update
  set empresa_id = excluded.empresa_id,
      nombre = excluded.nombre,
      capacidad = excluded.capacidad,
      precio_base = excluded.precio_base,
      descripcion = excluded.descripcion,
      activo = excluded.activo,
      experiencias = excluded.experiencias,
      modalidad_tarifa = excluded.modalidad_tarifa,
      ical_token = excluded.ical_token;

-- ---------------------------------------------------------------------------
-- 3. Extras del armador (4 gratuitos de serie + 4 de pago)
--    Regla del esquema: si `es_gratuito` ⇒ `price = 0`.
-- ---------------------------------------------------------------------------
insert into public.extras (id, empresa_proveedora_id, name, description, price, is_active, es_gratuito)
values
  ('e0000001-0000-4000-8000-000000000001', '1a67dda8-45ff-421b-a3c4-7943bda86113', 'Agua y refrescos', 'Agua mineral, refrescos y hielo a bordo.', 0, true, true),
  ('e0000002-0000-4000-8000-000000000002', '1a67dda8-45ff-421b-a3c4-7943bda86113', 'Toallas de playa', 'Toallas de algodón para todos los pasajeros.', 0, true, true),
  ('e0000003-0000-4000-8000-000000000003', '1a67dda8-45ff-421b-a3c4-7943bda86113', 'Cava y fruta de bienvenida', 'Botella de cava bien fría con fruta de temporada.', 0, true, true),
  ('e0000004-0000-4000-8000-000000000004', '1a67dda8-45ff-421b-a3c4-7943bda86113', 'Equipo de snorkel', 'Cuatro equipos de máscara y tubo.', 0, true, true),
  ('e0000005-0000-4000-8000-000000000005', '1a67dda8-45ff-421b-a3c4-7943bda86113', 'Seabob F5S', 'Scooter submarino Seabob F5S con instructor.', 250, true, false),
  ('e0000006-0000-4000-8000-000000000006', '1a67dda8-45ff-421b-a3c4-7943bda86113', 'Paddle surf', 'Tabla de paddle surf hinchable con pala y bomba.', 80, true, false),
  ('e0000007-0000-4000-8000-000000000007', '1a67dda8-45ff-421b-a3c4-7943bda86113', 'Catering a bordo', 'Menú mediterráneo para 8 personas servido a bordo.', 350, true, false),
  ('e0000008-0000-4000-8000-000000000008', '1a67dda8-45ff-421b-a3c4-7943bda86113', 'DJ a bordo', 'DJ con equipo de sonido durante 4 horas.', 150, true, false)
on conflict (id) do update
  set empresa_proveedora_id = excluded.empresa_proveedora_id,
      name = excluded.name,
      description = excluded.description,
      price = excluded.price,
      is_active = excluded.is_active,
      es_gratuito = excluded.es_gratuito;

-- ---------------------------------------------------------------------------
-- 4. Extras incluidos de serie por barco (`barco_incluidos`)
--    De aquí sale el checklist de cada reserva al sincronizarlo.
-- ---------------------------------------------------------------------------
insert into public.barco_incluidos (barco_id, extra_id)
select v.barco_id::uuid, v.extra_id::uuid
from (values
  ('b0000001-0000-4000-8000-000000000001', 'e0000001-0000-4000-8000-000000000001'),
  ('b0000001-0000-4000-8000-000000000001', 'e0000002-0000-4000-8000-000000000002'),
  ('b0000001-0000-4000-8000-000000000001', 'e0000003-0000-4000-8000-000000000003'),
  ('b0000001-0000-4000-8000-000000000001', 'e0000004-0000-4000-8000-000000000004'),
  ('b0000002-0000-4000-8000-000000000002', 'e0000001-0000-4000-8000-000000000001'),
  ('b0000002-0000-4000-8000-000000000002', 'e0000002-0000-4000-8000-000000000002'),
  ('b0000002-0000-4000-8000-000000000002', 'e0000003-0000-4000-8000-000000000003'),
  ('b0000002-0000-4000-8000-000000000002', 'e0000004-0000-4000-8000-000000000004'),
  ('b0000003-0000-4000-8000-000000000003', 'e0000001-0000-4000-8000-000000000001'),
  ('b0000003-0000-4000-8000-000000000003', 'e0000002-0000-4000-8000-000000000002'),
  ('b0000003-0000-4000-8000-000000000003', 'e0000004-0000-4000-8000-000000000004'),
  ('b0000004-0000-4000-8000-000000000004', 'e0000001-0000-4000-8000-000000000001'),
  ('b0000004-0000-4000-8000-000000000004', 'e0000002-0000-4000-8000-000000000002'),
  ('b0000004-0000-4000-8000-000000000004', 'e0000003-0000-4000-8000-000000000003')
) as v(barco_id, extra_id)
on conflict (barco_id, extra_id) do nothing;

-- ---------------------------------------------------------------------------
-- 5. Tarifas: 4 barcos × 2 temporadas (Alta y Baja) × 2 duraciones (3,5 h y 7 h)
--    Precio = precio_base × multiplicador de temporada × factor de duración.
--    Baja al 85 %, Alta al 125 % (migración 0056: solo existen Alta y Baja).
-- ---------------------------------------------------------------------------
insert into public.tarifas (barco_id, temporada_id, duracion_horas, price, route)
select
  b.barco_id,
  t.temporada_id,
  d.horas,
  round(b.precio_base * t.mult * d.factor, 0),
  'Estándar'
from (values
  ('b0000001-0000-4000-8000-000000000001'::uuid, 1650::numeric),
  ('b0000002-0000-4000-8000-000000000002'::uuid, 1450::numeric),
  ('b0000003-0000-4000-8000-000000000003'::uuid, 2200::numeric),
  ('b0000004-0000-4000-8000-000000000004'::uuid, 1850::numeric)
) as b(barco_id, precio_base)
cross join (values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 0.85::numeric),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc'::uuid, 1.25::numeric)
) as t(temporada_id, mult)
cross join (values
  (3.5::numeric, 0.70::numeric),
  (7::numeric, 1.00::numeric)
) as d(horas, factor)
on conflict (barco_id, temporada_id, duracion_horas, route) do update
  set price = excluded.price;

-- ---------------------------------------------------------------------------
-- 6. Acuerdos armador → agencias
--    · VIP Joel (flota completa) ....... 15 % · solo_barco
--    · Externa (Pershing 5X + Fjord 44)  10 % · solo_barco
-- ---------------------------------------------------------------------------
insert into public.acuerdos_agencia (
  id, armador_id, agencia_id, barcos, flota_completa, pct_comision, base_comisionable, conceptos_excluidos
)
values
  (
    'a0000001-0000-4000-8000-000000000001', '1a67dda8-45ff-421b-a3c4-7943bda86113',
    '7e2dfcbe-f098-4bc2-bf9c-cde9b7ee1118', null, true, 15.00, 'solo_barco',
    array['combustible', 'extras']::text[]
  ),
  (
    'a0000002-0000-4000-8000-000000000002', '1a67dda8-45ff-421b-a3c4-7943bda86113',
    '25883973-0ac7-41cd-ad2f-761578757a0e',
    array['b0000003-0000-4000-8000-000000000003', 'b0000004-0000-4000-8000-000000000004']::uuid[],
    false, 10.00, 'solo_barco', array['combustible', 'extras']::text[]
  )
on conflict (id) do update
  set armador_id = excluded.armador_id,
      agencia_id = excluded.agencia_id,
      barcos = excluded.barcos,
      flota_completa = excluded.flota_completa,
      pct_comision = excluded.pct_comision,
      base_comisionable = excluded.base_comisionable,
      conceptos_excluidos = excluded.conceptos_excluidos,
      updated_at = now();

-- ---------------------------------------------------------------------------
-- 7. Clientes (3: dos de la agencia VIP Joel y uno de la agencia Externa)
--    Alejandro Ruiz es el cliente recurrente (reserva pasada + propuesta viva).
-- ---------------------------------------------------------------------------
insert into public.clientes (
  id, nombre, apellidos, email, phone, nationality, consentimiento_rgpd,
  agencia_propietaria_id, proveniencia, proveniencia_detalle, referido_por
)
values
  (
    'c0000001-0000-4000-8000-000000000001', 'Alejandro', 'Ruiz',
    'alejandro.ruiz@example.com', '+34600111222', 'ES', true,
    '7e2dfcbe-f098-4bc2-bf9c-cde9b7ee1118', 'Referido',
    'Cliente recurrente de la agencia VIP Joel.', 'Joel Vidal'
  ),
  (
    'c0000002-0000-4000-8000-000000000002', 'Sofía', 'Lores',
    'sofia.lores@example.com', '+34600333444', 'ES', true,
    '7e2dfcbe-f098-4bc2-bf9c-cde9b7ee1118', 'Instagram',
    'Vio el reel del Pardo 38 y pidió disponibilidad por DM.', null
  ),
  (
    'c0000003-0000-4000-8000-000000000003', 'Mark', 'Jensen',
    'mark.jensen@example.com', '+34600555666', 'GB', true,
    '25883973-0ac7-41cd-ad2f-761578757a0e', 'WhatsApp',
    'Grupo de amigos alojado en Sant Antoni.', null
  )
on conflict (id) do update
  set nombre = excluded.nombre,
      apellidos = excluded.apellidos,
      email = excluded.email,
      phone = excluded.phone,
      nationality = excluded.nationality,
      consentimiento_rgpd = excluded.consentimiento_rgpd,
      agencia_propietaria_id = excluded.agencia_propietaria_id,
      proveniencia = excluded.proveniencia,
      proveniencia_detalle = excluded.proveniencia_detalle,
      referido_por = excluded.referido_por;

-- ---------------------------------------------------------------------------
-- 8. Embudo de leads (3: nuevo · contactado · convertido con RGPD firmado)
-- ---------------------------------------------------------------------------
insert into public.leads (
  id, agencia_id, client_id, source, status, notes, next_action_date,
  first_name, last_name, email, phone, budget, personas, fecha, duracion,
  proveniencia, proveniencia_detalle, consentimiento_rgpd, consentimiento_rgpd_at
)
values
  (
    'd0000001-0000-4000-8000-000000000001', '7e2dfcbe-f098-4bc2-bf9c-cde9b7ee1118', null,
    'Instagram', 'nuevo',
    'Quiere celebrar un cumpleaños en Formentera, grupo de 8. Pide opciones con patrón incluido.',
    now() + interval '2 days', 'Lucía', 'Fernández', 'lucia.fernandez@example.com',
    '+34611223344', 1800, '8', current_date + 7, '7 h · Full Day Mañana',
    'Instagram', 'DM respondido en menos de 10 minutos', true, now() - interval '1 day'
  ),
  (
    'd0000002-0000-4000-8000-000000000002', '25883973-0ac7-41cd-ad2f-761578757a0e', null,
    'WhatsApp', 'contactado',
    'Pidió presupuesto para el Pershing 5X con DJ a bordo. Le pasamos tarifa y esperamos respuesta.',
    now() + interval '1 day', 'Hugo', 'Martí', 'hugo.marti@example.com',
    '+34622334455', 2600, '8', current_date + 10, '7 h · Full Day Mañana',
    'WhatsApp', 'Llega desde el botón de la web', true, now() - interval '2 days'
  ),
  (
    'd0000003-0000-4000-8000-000000000003', '7e2dfcbe-f098-4bc2-bf9c-cde9b7ee1118',
    'c0000001-0000-4000-8000-000000000001', 'Referido', 'convertido',
    'Cliente recurrente: ya reservó con nosotros en septiembre. Propuesta enviada para el VanDutch 40.',
    null, 'Alejandro', 'Ruiz', 'alejandro.ruiz@example.com',
    '+34600111222', 1800, '6', current_date + 7, '7 h · Full Day Mañana',
    'Referido', 'Recomendado por otro cliente VIP', true, now() - interval '3 days'
  )
on conflict (id) do update
  set agencia_id = excluded.agencia_id,
      client_id = excluded.client_id,
      source = excluded.source,
      status = excluded.status,
      notes = excluded.notes,
      next_action_date = excluded.next_action_date,
      first_name = excluded.first_name,
      last_name = excluded.last_name,
      email = excluded.email,
      phone = excluded.phone,
      budget = excluded.budget,
      personas = excluded.personas,
      fecha = excluded.fecha,
      duracion = excluded.duracion,
      proveniencia = excluded.proveniencia,
      proveniencia_detalle = excluded.proveniencia_detalle,
      consentimiento_rgpd = excluded.consentimiento_rgpd,
      consentimiento_rgpd_at = coalesce(public.leads.consentimiento_rgpd_at, excluded.consentimiento_rgpd_at);

-- ---------------------------------------------------------------------------
-- 9. Propuestas
--    f0000001  ENVIADA   · sin firmar y sin version_terminos ⇒ el portal
--              /client/<id> permite aceptar términos, pagar depósito (Stripe)
--              y pagar el saldo. TBC vivo 30 días para toda la demo.
--    f0000002  ACEPTADA  · Pardo 38 dentro de 3 días (reserva pagada).
--    f0000003  ACEPTADA  · Pershing 5X de MAÑANA (reserva confirmada).
--    f0000004  ACEPTADA  · Fjord 44 de hace 20 días (reserva completada).
-- ---------------------------------------------------------------------------
insert into public.propuestas (
  id, agencia_id, cliente_id, barco_id, fecha, clave_franja,
  base_price, extras_price, discount, total_price, status,
  terminos_aceptados_at, version_terminos, created_at
)
values
  (
    'f0000001-0000-4000-8000-000000000001', '7e2dfcbe-f098-4bc2-bf9c-cde9b7ee1118',
    'c0000001-0000-4000-8000-000000000001', 'b0000001-0000-4000-8000-000000000001',
    current_date + 7, '10:00-17:00 (Full Day Mañana)',
    1650, 250, 100, 1800, 'enviada',
    null, null, now() - interval '1 day'
  ),
  (
    'f0000002-0000-4000-8000-000000000002', '7e2dfcbe-f098-4bc2-bf9c-cde9b7ee1118',
    'c0000002-0000-4000-8000-000000000002', 'b0000002-0000-4000-8000-000000000002',
    current_date + 3, '10:00-17:00 (Full Day Mañana)',
    1450, 250, 0, 1700, 'aceptada',
    now() - interval '1 day', 'v3-2026-12', now() - interval '2 days'
  ),
  (
    'f0000003-0000-4000-8000-000000000003', '25883973-0ac7-41cd-ad2f-761578757a0e',
    'c0000003-0000-4000-8000-000000000003', 'b0000003-0000-4000-8000-000000000003',
    current_date + 1, '10:00-17:00 (Full Day Mañana)',
    2200, 250, 0, 2450, 'aceptada',
    now() - interval '2 hours', 'v3-2026-12', now() - interval '1 day'
  ),
  (
    'f0000004-0000-4000-8000-000000000004', '7e2dfcbe-f098-4bc2-bf9c-cde9b7ee1118',
    'c0000001-0000-4000-8000-000000000001', 'b0000004-0000-4000-8000-000000000004',
    current_date - 20, '14:00-21:00 (Full Day Tarde)',
    1850, 0, 0, 1850, 'aceptada',
    now() - interval '21 days', 'v3-2026-12', now() - interval '22 days'
  )
on conflict (id) do update
  set agencia_id = excluded.agencia_id,
      cliente_id = excluded.cliente_id,
      barco_id = excluded.barco_id,
      fecha = excluded.fecha,
      clave_franja = excluded.clave_franja,
      base_price = excluded.base_price,
      extras_price = excluded.extras_price,
      discount = excluded.discount,
      total_price = excluded.total_price,
      status = excluded.status,
      terminos_aceptados_at = coalesce(public.propuestas.terminos_aceptados_at, excluded.terminos_aceptados_at),
      version_terminos = coalesce(public.propuestas.version_terminos, excluded.version_terminos);

-- ---------------------------------------------------------------------------
-- 10. Disponibilidad (calendario)
--     · Pershing 5X mañana ................ reservado (agencia Externa)
--     · Pardo 38 dentro de 3 días ......... reservado (VIP Joel)
--     · VanDutch 40 dentro de 7 días ...... TBC vivo (VIP Joel · propuesta enviada)
--     · Fjord 44 hace 20 días ............. reservado (histórico completado)
-- ---------------------------------------------------------------------------
insert into public.disponibilidad (
  barco_id, fecha, clave_franja, estado, expires_at, agencia_reservada_id, franja_id
)
values
  (
    'b0000003-0000-4000-8000-000000000003', current_date + 1, '10:00-17:00 (Full Day Mañana)',
    'reservado', null, '25883973-0ac7-41cd-ad2f-761578757a0e', '736038d4-f697-43d7-a81b-4044f2265437'
  ),
  (
    'b0000002-0000-4000-8000-000000000002', current_date + 3, '10:00-17:00 (Full Day Mañana)',
    'reservado', null, '7e2dfcbe-f098-4bc2-bf9c-cde9b7ee1118', '736038d4-f697-43d7-a81b-4044f2265437'
  ),
  (
    'b0000001-0000-4000-8000-000000000001', current_date + 7, '10:00-17:00 (Full Day Mañana)',
    'tbc', now() + interval '30 days', '7e2dfcbe-f098-4bc2-bf9c-cde9b7ee1118', '736038d4-f697-43d7-a81b-4044f2265437'
  ),
  (
    'b0000004-0000-4000-8000-000000000004', current_date - 20, '14:00-21:00 (Full Day Tarde)',
    'reservado', null, '7e2dfcbe-f098-4bc2-bf9c-cde9b7ee1118', 'fea6bc0c-f025-4493-8a83-16fc6dc60e3b'
  )
on conflict (barco_id, fecha, clave_franja) do update
  set estado = excluded.estado,
      expires_at = excluded.expires_at,
      agencia_reservada_id = excluded.agencia_reservada_id,
      franja_id = excluded.franja_id;

-- ---------------------------------------------------------------------------
-- 11. Reservas
--     de000001  MAÑANA  confirmada · Pershing 5X · Mark Jensen · capitán asignado
--     de000002  +3 días pagada     · Pardo 38    · Sofía Lores
--     de000003  -20 días completada· Fjord 44    · Alejandro Ruiz (recurrente)
--     Los triggers `trg_mov_*` generan el historial y las notificaciones.
--     El ON CONFLICT solo actualiza si cambian fecha/estado/importe: así una
--     segunda ejecución el mismo día no inserta movimientos duplicados
--     (`pagada` y `completada` dispararían otra entrada de historial).
-- ---------------------------------------------------------------------------
insert into public.reservas (
  id, proposal_id, cliente_id, barco_id, fecha, clave_franja,
  status, total_price, assigned_captain_id, created_at
)
values
  (
    'de000001-0000-4000-8000-000000000001', 'f0000003-0000-4000-8000-000000000003',
    'c0000003-0000-4000-8000-000000000003', 'b0000003-0000-4000-8000-000000000003',
    current_date + 1, '10:00-17:00 (Full Day Mañana)',
    'confirmada', 2470, '8611327d-fe83-4d56-b7fb-fedbae1bfc5b', now() - interval '6 hours'
  ),
  (
    'de000002-0000-4000-8000-000000000002', 'f0000002-0000-4000-8000-000000000002',
    'c0000002-0000-4000-8000-000000000002', 'b0000002-0000-4000-8000-000000000002',
    current_date + 3, '10:00-17:00 (Full Day Mañana)',
    'pagada', 1720, '8611327d-fe83-4d56-b7fb-fedbae1bfc5b', now() - interval '1 day'
  ),
  (
    'de000003-0000-4000-8000-000000000003', 'f0000004-0000-4000-8000-000000000004',
    'c0000001-0000-4000-8000-000000000001', 'b0000004-0000-4000-8000-000000000004',
    current_date - 20, '14:00-21:00 (Full Day Tarde)',
    'completada', 1870, '8611327d-fe83-4d56-b7fb-fedbae1bfc5b', now() - interval '21 days'
  )
on conflict (id) do update
  set proposal_id = excluded.proposal_id,
      cliente_id = excluded.cliente_id,
      barco_id = excluded.barco_id,
      fecha = excluded.fecha,
      clave_franja = excluded.clave_franja,
      status = excluded.status,
      total_price = excluded.total_price,
      assigned_captain_id = excluded.assigned_captain_id
  where (public.reservas.fecha,
         public.reservas.clave_franja,
         public.reservas.status,
         public.reservas.total_price)
        is distinct from
        (excluded.fecha,
         excluded.clave_franja,
         excluded.status,
         excluded.total_price);

-- ---------------------------------------------------------------------------
-- 12. Líneas de reserva (desglose del portal cliente y base de los cobros)
--     Convención del piloto: la línea `barco` es el DEPÓSITO
--     (base_price × pct_deposito / 100), `extra` los extras prepago y
--     `tasa_plataforma` la tasa fija de 20 €. El saldo se cobra en efectivo.
-- ---------------------------------------------------------------------------
insert into public.lineas_reserva (
  id, reserva_id, tipo, referencia_id, empresa_cobradora_id, importe, pct_deposito
)
values
  -- de000001 · Pershing 5X · 2200 + 250 extras ⇒ depósito 660 · extra 250 · tasa 20 · saldo 1540
  ('1a000001-0000-4000-8000-000000000001', 'de000001-0000-4000-8000-000000000001', 'barco', null, '1a67dda8-45ff-421b-a3c4-7943bda86113', 660.00, 30),
  ('1a000002-0000-4000-8000-000000000002', 'de000001-0000-4000-8000-000000000001', 'extra', 'e0000005-0000-4000-8000-000000000005', '1a67dda8-45ff-421b-a3c4-7943bda86113', 250.00, null),
  ('1a000003-0000-4000-8000-000000000003', 'de000001-0000-4000-8000-000000000001', 'tasa_plataforma', null, null, 20.00, null),
  -- de000002 · Pardo 38 · 1450 + 250 extras ⇒ depósito 435 · extra 250 · tasa 20 · saldo 1015
  ('1a000011-0000-4000-8000-000000000011', 'de000002-0000-4000-8000-000000000002', 'barco', null, '1a67dda8-45ff-421b-a3c4-7943bda86113', 435.00, 30),
  ('1a000012-0000-4000-8000-000000000012', 'de000002-0000-4000-8000-000000000002', 'extra', 'e0000005-0000-4000-8000-000000000005', '1a67dda8-45ff-421b-a3c4-7943bda86113', 250.00, null),
  ('1a000013-0000-4000-8000-000000000013', 'de000002-0000-4000-8000-000000000002', 'tasa_plataforma', null, null, 20.00, null),
  -- de000003 · Fjord 44 · 1850 sin extras ⇒ depósito 555 · tasa 20 · saldo 1295
  ('1a000021-0000-4000-8000-000000000021', 'de000003-0000-4000-8000-000000000003', 'barco', null, '1a67dda8-45ff-421b-a3c4-7943bda86113', 555.00, 30),
  ('1a000022-0000-4000-8000-000000000022', 'de000003-0000-4000-8000-000000000003', 'tasa_plataforma', null, null, 20.00, null)
on conflict (id) do update
  set reserva_id = excluded.reserva_id,
      tipo = excluded.tipo,
      referencia_id = excluded.referencia_id,
      empresa_cobradora_id = excluded.empresa_cobradora_id,
      importe = excluded.importe,
      pct_deposito = excluded.pct_deposito;

-- ---------------------------------------------------------------------------
-- 13. Pagos
--     Stripe: depósito + extras prepago + tasa de plataforma (completados).
--     Efectivo: saldo. Completado en la reserva pagada y en la pasada;
--     pendiente de cobrar en la salida de mañana.
--     `trg_mov_pagos` añade un movimiento al historial por cada pago.
--     ON CONFLICT DO NOTHING: el historial solo debe generarse una vez.
-- ---------------------------------------------------------------------------
insert into public.pagos (
  id, reserva_id, type, method, amount, status, stripe_payment_intent_id,
  linea_id, empresa_cobradora_id, application_fee, created_at
)
values
  -- de000001 · reserva de MAÑANA (Pershing 5X)
  ('2a000001-0000-4000-8000-000000000001', 'de000001-0000-4000-8000-000000000001', 'deposito', 'stripe', 660.00, 'completado', 'pi_demo_tribe_manana_dep', '1a000001-0000-4000-8000-000000000001', '1a67dda8-45ff-421b-a3c4-7943bda86113', 20.00, now() - interval '5 hours'),
  ('2a000002-0000-4000-8000-000000000002', 'de000001-0000-4000-8000-000000000001', 'extra', 'stripe', 250.00, 'completado', 'pi_demo_tribe_manana_ext', '1a000002-0000-4000-8000-000000000002', '1a67dda8-45ff-421b-a3c4-7943bda86113', 20.00, now() - interval '5 hours'),
  ('2a000003-0000-4000-8000-000000000003', 'de000001-0000-4000-8000-000000000001', 'tarifa_fija', 'stripe', 20.00, 'completado', 'pi_demo_tribe_manana_tasa', '1a000003-0000-4000-8000-000000000003', null, 20.00, now() - interval '5 hours'),
  ('2a000004-0000-4000-8000-000000000004', 'de000001-0000-4000-8000-000000000001', 'saldo', 'efectivo', 1540.00, 'pendiente', null, null, null, null, now() - interval '1 hour'),
  -- de000002 · reserva PAGADA (Pardo 38)
  ('2a000011-0000-4000-8000-000000000011', 'de000002-0000-4000-8000-000000000002', 'deposito', 'stripe', 435.00, 'completado', 'pi_demo_tribe_pagada_dep', '1a000011-0000-4000-8000-000000000011', '1a67dda8-45ff-421b-a3c4-7943bda86113', 20.00, now() - interval '2 days'),
  ('2a000012-0000-4000-8000-000000000012', 'de000002-0000-4000-8000-000000000002', 'extra', 'stripe', 250.00, 'completado', 'pi_demo_tribe_pagada_ext', '1a000012-0000-4000-8000-000000000012', '1a67dda8-45ff-421b-a3c4-7943bda86113', 20.00, now() - interval '2 days'),
  ('2a000013-0000-4000-8000-000000000013', 'de000002-0000-4000-8000-000000000002', 'tarifa_fija', 'stripe', 20.00, 'completado', 'pi_demo_tribe_pagada_tasa', '1a000013-0000-4000-8000-000000000013', null, 20.00, now() - interval '2 days'),
  ('2a000014-0000-4000-8000-000000000014', 'de000002-0000-4000-8000-000000000002', 'saldo', 'efectivo', 1015.00, 'completado', null, null, null, null, now() - interval '1 day'),
  -- de000003 · reserva PASADA (Fjord 44)
  ('2a000021-0000-4000-8000-000000000021', 'de000003-0000-4000-8000-000000000003', 'deposito', 'stripe', 555.00, 'completado', 'pi_demo_tribe_pasada_dep', '1a000021-0000-4000-8000-000000000021', '1a67dda8-45ff-421b-a3c4-7943bda86113', 20.00, now() - interval '21 days'),
  ('2a000022-0000-4000-8000-000000000022', 'de000003-0000-4000-8000-000000000003', 'tarifa_fija', 'stripe', 20.00, 'completado', 'pi_demo_tribe_pasada_tasa', '1a000022-0000-4000-8000-000000000022', null, 20.00, now() - interval '21 days'),
  ('2a000023-0000-4000-8000-000000000023', 'de000003-0000-4000-8000-000000000003', 'saldo', 'efectivo', 1295.00, 'completado', null, null, null, null, now() - interval '20 days')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 14. Comisiones y abonos
--     com1 · Externa · reserva de MAÑANA · 10 % de 2200 = 220 € ·
--            estado `pagada_armador` con abono parcial de 100 € pendiente
--            de confirmación por la agencia.
--     com2 · VIP Joel · reserva PAGADA · 15 % de 1450 = 217,50 € ·
--            `pagada` con abono verificado y confirmado.
--     com3 · VIP Joel · reserva PASADA · 15 % de 1850 = 277,50 € ·
--            `pendiente` de liquidar.
--     ON CONFLICT DO NOTHING: `trg_mov_comisiones` y `trg_mov_abonos`
--     escriben el historial al insertar; no debe repetirse.
-- ---------------------------------------------------------------------------
insert into public.comisiones (
  id, reserva_id, agency_id, owner_id, porcentaje, base_amount, commission_amount,
  estado, pagada_el, referencia, pagada_por, confirmada_el,
  declarada_por_agencia, monto_pagado, created_at
)
values
  (
    '3a000001-0000-4000-8000-000000000001', 'de000001-0000-4000-8000-000000000001',
    '25883973-0ac7-41cd-ad2f-761578757a0e', '1a67dda8-45ff-421b-a3c4-7943bda86113',
    10.00, 2200.00, 220.00, 'pagada_armador', now() - interval '1 hour',
    'TRF-TRIBE-2026-002', 'efd232f0-9f53-4b10-a412-024de26254f8', null,
    false, 0, now() - interval '2 hours'
  ),
  (
    '3a000002-0000-4000-8000-000000000002', 'de000002-0000-4000-8000-000000000002',
    '7e2dfcbe-f098-4bc2-bf9c-cde9b7ee1118', '1a67dda8-45ff-421b-a3c4-7943bda86113',
    15.00, 1450.00, 217.50, 'pagada', now() - interval '1 day',
    'TRF-VIP-2026-001', '34c34a03-2a00-4417-9dd9-eb98faeffd10', now() - interval '1 day',
    true, 217.50, now() - interval '2 days'
  ),
  (
    '3a000003-0000-4000-8000-000000000003', 'de000003-0000-4000-8000-000000000003',
    '7e2dfcbe-f098-4bc2-bf9c-cde9b7ee1118', '1a67dda8-45ff-421b-a3c4-7943bda86113',
    15.00, 1850.00, 277.50, 'pendiente', null,
    null, null, null,
    false, 0, now() - interval '20 days'
  )
on conflict (id) do nothing;

insert into public.comision_abonos (
  id, comision_id, empresa_emisora_id, rol_actor, monto, referencia, notas,
  metodo_pago, estado_verificacion, motivo_rechazo, verificado_el, created_at
)
values
  (
    '4a000001-0000-4000-8000-000000000001', '3a000002-0000-4000-8000-000000000002',
    '7e2dfcbe-f098-4bc2-bf9c-cde9b7ee1118', 'agencia', 217.50,
    'TRF-VIP-2026-001', 'Liquidación completa de la comisión de la reserva del Pardo 38.',
    'transferencia', 'confirmado', null, now() - interval '1 day', now() - interval '1 day'
  ),
  (
    '4a000002-0000-4000-8000-000000000002', '3a000001-0000-4000-8000-000000000001',
    '1a67dda8-45ff-421b-a3c4-7943bda86113', 'armador', 100.00,
    'TRF-TRIBE-2026-002', 'A cuenta del 10 % de la reserva del Pershing 5X.',
    'transferencia', 'pendiente_confirmacion', null, null, now() - interval '1 hour'
  )
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 15. Tripulación asignada a cada salida (`reserva_tripulacion`)
--     Usuarios de THE TRIBE: capitán `8611327d…`, marinero `81fd9506…`
--     (son ids de public.usuarios, no de auth.users).
-- ---------------------------------------------------------------------------
insert into public.reserva_tripulacion (id, reserva_id, usuario_id, rol_en_salida)
values
  ('5a000001-0000-4000-8000-000000000001', 'de000001-0000-4000-8000-000000000001', '8611327d-fe83-4d56-b7fb-fedbae1bfc5b', 'capitan'),
  ('5a000002-0000-4000-8000-000000000002', 'de000001-0000-4000-8000-000000000001', '81fd9506-8f15-47ca-a088-6b78e8e81804', 'marinero'),
  ('5a000011-0000-4000-8000-000000000011', 'de000002-0000-4000-8000-000000000002', '8611327d-fe83-4d56-b7fb-fedbae1bfc5b', 'capitan'),
  ('5a000021-0000-4000-8000-000000000021', 'de000003-0000-4000-8000-000000000003', '8611327d-fe83-4d56-b7fb-fedbae1bfc5b', 'capitan'),
  ('5a000022-0000-4000-8000-000000000022', 'de000003-0000-4000-8000-000000000003', '81fd9506-8f15-47ca-a088-6b78e8e81804', 'marinero')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 16. Checklist de preparación
--     Los ítems los crean solos los triggers `fn_sync_checklist_reserva` /
--     `fn_sync_checklist_barco` a partir de `barco_incluidos` y de las líneas
--     `extra`. Aquí solo marcamos los dos primeros ítems del barco de la
--     salida de mañana como completados por el capitán.
-- ---------------------------------------------------------------------------
with dos_primeros as (
  select id
  from public.reserva_checklist_items
  where reserva_id = 'de000001-0000-4000-8000-000000000001'
    and origen = 'incluido_barco'
  order by orden, created_at
  limit 2
)
update public.reserva_checklist_items c
   set completado = true,
       completado_por = '8611327d-fe83-4d56-b7fb-fedbae1bfc5b',
       completado_el = now() - interval '90 minutes'
  from dos_primeros d
 where c.id = d.id
   and c.completado = false;

-- ---------------------------------------------------------------------------
-- 17. Gastos operativos de THE TRIBE (`gastos_empresa`)
--     Alimentan /dashboard/finanzas y la rentabilidad por barco.
-- ---------------------------------------------------------------------------
insert into public.gastos_empresa (
  id, empresa_id, barco_id, categoria, concepto, importe, moneda, fecha,
  notas, creado_por
)
values
  (
    '8a000001-0000-4000-8000-000000000001', '1a67dda8-45ff-421b-a3c4-7943bda86113',
    'b0000003-0000-4000-8000-000000000003', 'combustible',
    'Repostaje antes de la salida · Pershing 5X', 480.00, 'EUR', current_date - 2,
    'Gasóleo premium · 320 L', 'efd232f0-9f53-4b10-a412-024de26254f8'
  ),
  (
    '8a000002-0000-4000-8000-000000000002', '1a67dda8-45ff-421b-a3c4-7943bda86113',
    null, 'amarre',
    'Amarre mensual · Club Nàutic Sant Antoni', 620.00, 'EUR', current_date - 5,
    'Cuota de pantalán de toda la flota', 'efd232f0-9f53-4b10-a412-024de26254f8'
  ),
  (
    '8a000003-0000-4000-8000-000000000003', '1a67dda8-45ff-421b-a3c4-7943bda86113',
    'b0000001-0000-4000-8000-000000000001', 'mantenimiento',
    'Revisión motor y cambio de aceite · VanDutch 40', 1450.00, 'EUR', current_date - 10,
    'Revisión de las 500 h en varadero', 'efd232f0-9f53-4b10-a412-024de26254f8'
  ),
  (
    '8a000004-0000-4000-8000-000000000004', '1a67dda8-45ff-421b-a3c4-7943bda86113',
    'b0000002-0000-4000-8000-000000000002', 'limpieza',
    'Limpieza a fondo y detailing · Pardo 38', 180.00, 'EUR', current_date - 1,
    'Preparación para la salida de dentro de 3 días', 'efd232f0-9f53-4b10-a412-024de26254f8'
  ),
  (
    '8a000005-0000-4000-8000-000000000005', '1a67dda8-45ff-421b-a3c4-7943bda86113',
    null, 'seguro',
    'Póliza anual de protección y responsabilidad civil (flota)', 3200.00, 'EUR', current_date - 15,
    'Prima fraccionada · vencimiento anual', 'efd232f0-9f53-4b10-a412-024de26254f8'
  )
on conflict (id) do update
  set barco_id = excluded.barco_id,
      categoria = excluded.categoria,
      concepto = excluded.concepto,
      importe = excluded.importe,
      fecha = excluded.fecha,
      notas = excluded.notas;

-- ---------------------------------------------------------------------------
-- 18. Pagos a trabajadores (`pagos_empleados`)
--     Dos nóminas del mes anterior ya abonadas y dos pagos pendientes
--     (bono del capitán y complemento del marinero).
--     `empleado_id` referencia public.usuarios(id).
-- ---------------------------------------------------------------------------
insert into public.pagos_empleados (
  id, empresa_id, empleado_id, tipo, concepto, importe, moneda,
  periodo_desde, periodo_hasta, fecha_pago, estado, metodo_pago,
  referencia_externa, notas, creado_por
)
values
  (
    '9a000001-0000-4000-8000-000000000001', '1a67dda8-45ff-421b-a3c4-7943bda86113',
    '8611327d-fe83-4d56-b7fb-fedbae1bfc5b', 'nómina', 'Nómina mensual · capitán',
    2400.00, 'EUR',
    (date_trunc('month', current_date) - interval '1 month')::date,
    (date_trunc('month', current_date) - interval '1 day')::date,
    current_date - 3, 'pagado', 'transferencia', 'NOM-TRIBE-2026-001',
    'Domiciliación habitual', 'efd232f0-9f53-4b10-a412-024de26254f8'
  ),
  (
    '9a000002-0000-4000-8000-000000000002', '1a67dda8-45ff-421b-a3c4-7943bda86113',
    '81fd9506-8f15-47ca-a088-6b78e8e81804', 'nómina', 'Nómina mensual · marinero',
    1650.00, 'EUR',
    (date_trunc('month', current_date) - interval '1 month')::date,
    (date_trunc('month', current_date) - interval '1 day')::date,
    current_date - 3, 'pagado', 'transferencia', 'NOM-TRIBE-2026-002',
    'Domiciliación habitual', 'efd232f0-9f53-4b10-a412-024de26254f8'
  ),
  (
    '9a000003-0000-4000-8000-000000000003', '1a67dda8-45ff-421b-a3c4-7943bda86113',
    '8611327d-fe83-4d56-b7fb-fedbae1bfc5b', 'bono', 'Bono por salidas extra de temporada alta',
    300.00, 'EUR', null, null, current_date + 5, 'pendiente', 'transferencia',
    null, 'Acordado con Marc tras cerrar agosto', 'efd232f0-9f53-4b10-a412-024de26254f8'
  ),
  (
    '9a000004-0000-4000-8000-000000000004', '1a67dda8-45ff-421b-a3c4-7943bda86113',
    '81fd9506-8f15-47ca-a088-6b78e8e81804', 'complemento', 'Dietas y horas extra de la semana',
    120.00, 'EUR', null, null, current_date + 5, 'pendiente', 'metálico',
    null, 'Se abona junto al bono del capitán', 'efd232f0-9f53-4b10-a412-024de26254f8'
  )
on conflict (id) do update
  set empleado_id = excluded.empleado_id,
      tipo = excluded.tipo,
      concepto = excluded.concepto,
      importe = excluded.importe,
      periodo_desde = excluded.periodo_desde,
      periodo_hasta = excluded.periodo_hasta,
      fecha_pago = excluded.fecha_pago,
      estado = excluded.estado,
      metodo_pago = excluded.metodo_pago,
      referencia_externa = excluded.referencia_externa,
      notas = excluded.notas,
      actualizado_en = now();

-- ---------------------------------------------------------------------------
-- 19. Inbox de WhatsApp (`whatsapp_conversaciones` + `whatsapp_mensajes`)
--     Hilos de THE TRIBE con Mark Jensen (salida de mañana, 1 sin leer) y
--     con Alejandro Ruiz (propuesta viva, leído).
--     `telefono_cliente` coincide con `clientes.phone`.
-- ---------------------------------------------------------------------------
insert into public.whatsapp_conversaciones (
  id, empresa_id, telefono_cliente, nombre_cliente, ultimo_mensaje,
  ultimo_mensaje_el, no_leidos
)
values
  (
    '6a000001-0000-4000-8000-000000000001', '1a67dda8-45ff-421b-a3c4-7943bda86113',
    '+34600555666', 'Mark Jensen', 'Perfecto, gracias. ¿Podemos llevar bebida propia a bordo?',
    now() - interval '45 minutes', 1
  ),
  (
    '6a000002-0000-4000-8000-000000000002', '1a67dda8-45ff-421b-a3c4-7943bda86113',
    '+34600111222', 'Alejandro Ruiz',
    'Te acabo de enviar la propuesta con el depósito del 30 %. Cualquier duda me dices.',
    now() - interval '23 hours', 0
  )
on conflict (empresa_id, telefono_cliente) do update
  set nombre_cliente = excluded.nombre_cliente,
      ultimo_mensaje = excluded.ultimo_mensaje,
      ultimo_mensaje_el = excluded.ultimo_mensaje_el,
      no_leidos = excluded.no_leidos;

insert into public.whatsapp_mensajes (
  id, conversacion_id, direccion, cuerpo, meta_message_id, enviado_por, created_at
)
values
  -- Hilo con Mark Jensen (salida de mañana en el Pershing 5X)
  (
    '7a000001-0000-4000-8000-000000000001', '6a000001-0000-4000-8000-000000000001',
    'entrante',
    'Hola! Somos un grupo de 6 y salimos mañana en el Pershing 5X. ¿A qué hora tenemos que estar en el puerto?',
    'wamid.demo.tribe.0001', null, now() - interval '2 hours'
  ),
  (
    '7a000002-0000-4000-8000-000000000002', '6a000001-0000-4000-8000-000000000001',
    'saliente',
    '¡Hola Mark! Os esperamos a las 09:45 en el pantalán del Club Nàutic. El capitán os escribirá esta tarde para coordinar el embarque.',
    'wamid.demo.tribe.0002', 'efd232f0-9f53-4b10-a412-024de26254f8', now() - interval '100 minutes'
  ),
  (
    '7a000003-0000-4000-8000-000000000003', '6a000001-0000-4000-8000-000000000001',
    'entrante',
    'Perfecto, gracias. ¿Podemos llevar bebida propia a bordo?',
    'wamid.demo.tribe.0003', null, now() - interval '45 minutes'
  ),
  -- Hilo con Alejandro Ruiz (propuesta viva del VanDutch 40)
  (
    '7a000011-0000-4000-8000-000000000011', '6a000002-0000-4000-8000-000000000002',
    'entrante',
    'Hola Joel, ¿sigue disponible el VanDutch 40 para el próximo fin de semana?',
    'wamid.demo.tribe.0011', null, now() - interval '26 hours'
  ),
  (
    '7a000012-0000-4000-8000-000000000012', '6a000002-0000-4000-8000-000000000002',
    'saliente',
    'Sí Alejandro, te acabo de enviar la propuesta con el depósito del 30 %. Cualquier duda me dices.',
    'wamid.demo.tribe.0012', '34c34a03-2a00-4417-9dd9-eb98faeffd10', now() - interval '23 hours'
  )
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Fin del seed. Idempotente: se puede ejecutar tantas veces como se quiera.
-- ---------------------------------------------------------------------------

