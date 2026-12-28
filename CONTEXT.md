# CONTEXT — Boating Ibiza / THE TRIBE

> Estado vigente del proyecto (última actualización: 2026-12-28).
> Histórico de las entradas `0001`–`0049`: [`docs/archivo/CONTEXT-HISTORICO-0001-0049.md`](docs/archivo/CONTEXT-HISTORICO-0001-0049.md).

## 1. Qué es este proyecto

**Boating Ibiza** es una plataforma SaaS náutica multiempresa (multi-tenant) para
la gestión de reservas de barcos, agencias, armadores, proveedores de servicios y
personal de operación. **IMA Club** es la agencia principal del piloto y
**THE TRIBE** (armador, Marc) la flota de referencia; cada agencia/armador es un
tenant más.

### Documentos y jerarquía

| Documento | Estado | Uso |
|---|---|---|
| `docs/Boating-Ibiza-Especificacion-Funcional-v3.md` | ✅ **CANÓNICO** | Fuente de verdad única. Implementar siempre desde aquí. |
| `docs/archive/Boating-Ibiza-Resumen-Maestro-v2.md` | 🔴 OBSOLETO | Solo histórico. **NO implementar desde él.** |
| `docs/archive/CHANGELOG-v2-a-v3.md` | Referencia | Diferencias v2 → v3 si hay duda. |

Si hay contradicción entre v2 y v3, **gana v3**; avisar antes de implementar algo
que v3 corrigió. No leer la especificación completa: solo las secciones (§) de la
tarea.

- Flota y tarifas oficiales 2027 (14 barcos): docs/datos/flota-the-tribe-2027.md (leer solo al tocar flota/tarifas).

## 2. Arquitectura vigente

- **Stack**: Next.js 16.4.3 (App Router, Turbopack) · React 19 · TypeScript 5 ·
  Tailwind 4 · `@supabase/ssr` · Stripe Connect (`stripe@23`) · Resend ·
  WhatsApp Cloud API (Meta) · `pg_cron` en Supabase · Vercel.
- **Estructura**: `app/` (Server Components por defecto; `"use client"`
  justificado), `app/actions/` (Server Actions con Zod), `app/api/` (webhooks y
  endpoints públicos/internos), `utils/` (helpers; `server-only` cuando toca),
  `supabase/migrations/` (última aplicada: `0056`), `scripts/`, `docs/`.
- **Multi-tenant**: el vínculo usuario–empresa vive **solo** en `membresias`
  (N:M); RLS estricto; helpers `SECURITY DEFINER` en esquema `private`
  (`search_path = ''`, `EXECUTE` solo `authenticated`); ninguna política para
  `anon` (el portal público va con service role validando el UUID);
  `config_plataforma` se lee siempre de tabla (ningún importe ni porcentaje fijo
  en código).
- **BD** (Supabase cloud, proyecto `yxlciorjqvbsfzbhtrkm`): **59 tablas**,
  9 enums, 113 relaciones y 16 funciones RPC; tipos en `utils/database.types.ts`
  (regenerar con `npm run db:types` desde `scripts/schema-snapshot.txt`).
- **Motor TBC**: `reservar_tbc`, `liberar_tbc`, `liberar_tbc_expirados`,
  `barcos_disponibles`; `disponibilidad` con índice único
  (`barco_id`, `fecha`, `clave_franja`); solapes reales por horas de
  `franjas_horarias`; bloqueos manuales del armador `estado = 'bloqueado'`.
  Jobs `pg_cron`: `liberar-tbc-expirados-cada-minuto`,
  `liberar-tbc-externas-cada-minuto` y `arm-alertas-operativas-cada-15m`.
- **Pagos**: Stripe Connect con *direct charges* por `empresa_cobradora_id`,
  SetupIntent en plataforma + clonado de tarjeta por cuenta, 3D Secure con
  `handleNextAction`, `/api/stripe/cobrar` idempotente y
  `/api/webhooks/stripe` firmado. La reserva nace **confirmada** solo tras el
  cobro (`confirmar_pago_propuesta`, atómica con `FOR UPDATE`). Comisión única
  por reserva calculada con `acuerdos_agencia`; ledger en `comisiones_ledger`.
- **Operación**: emails transaccionales + QR de embarque (`/checkin/[token]`),
  vista capitán (`/dashboard/capitan`), incidencias con enrutamiento ARM,
  contratos electrónicos (`reserva_contratos`), extras, propinas privadas,
  saldo cobrado en efectivo/TPV (`cobrar_saldo_manual`).
- **Canales externos**: API keys (`canales_api_keys`), feeds iCal
  (`canales_feeds_ical`), webhook `POST /api/canales/reservas` con estados
  `confirmada | tbc | cancelada`, `expira_el`, moneda y recálculo en servidor
  de tarifas + extras, sincronizador `utils/canales-sincronizacion.ts`, widget
  embebible `/embed/disponibilidad` (ámbito «Toda la flota», `lang=es|en`) y
  `GET /api/canales/flota` con la ficha completa de reserva por barco. Las
  agencias VIP (`nivel_agente = 'vip'`) ven `/dashboard/canales`, gestionan sus
  API keys y su widget es white-label; feeds, tokens y webhook siguen siendo del
  armador.
- **Visibilidad global de flota (migración `0049`)**: el armador ve clientes,
  propuestas y reservas de toda su flota (modo flota, clientes en solo lectura)
  con pastilla de origen (`OrigenFlotaBadge`) y filtros Activas/Todas.
- **Reservas históricas (migraciones `0051`/`0052`)**: `reservas.es_historica`,
  `origen_registro` (`plataforma | pdf_historico | manual_admin`),
  `archivo_origen_hash` (idempotencia de importación) y `notas_migracion`. Las
  históricas no generan movimientos, avisos ni checklist, no tocan Stripe ni
  emails y no se pueden cancelar; KPIs, informes y crons leen solo
  `es_historica = false`, mientras que clientes y la tabla de reservas sí las
  muestran. Importación desde PDF/texto pegado
  (`utils/importador-reservas.ts`, `utils/pdf-texto.ts`,
  `/api/reservas/extraer-pdf`, `app/actions/reservas-historicas.ts`) y alta
  manual 2027 (`crearReservaManual`, fecha ≥ hoy, sin choque con reservas vivas).
- **i18n**: `utils/i18n.ts` ES/EN (calendario, canales, reservas, acuerdos,
  flota, origen…). Sin literales nuevos en pantallas.
- **Tutoriales**: `utils/tutoriales-seccion.ts` ES/EN + anclas
  `data-seccion-tour="..."` / `data-tour-tab="..."` (regla permanente).
- **Gate de calidad**: `scripts/_gate-build.cmd` ejecuta con `node` directo, en
  secuencia, `node_modules\typescript\bin\tsc --noEmit`,
  `node_modules\eslint\bin\eslint.js app utils --format compact` y
  `node_modules\next\dist\bin\next build`, y deja en `cierre-out.txt` los exit
  codes reales (`TSC_EXIT`, `ESLINT_EXIT`, `BUILD_EXIT`) y `GATE_BUILD_OK` (o
  `GATE_BUILD_FAIL`). Se lanza desacoplado con
  `Start-Process -WindowStyle Hidden -FilePath cmd.exe -ArgumentList '/c','scripts\_gate-build.cmd'`.
   Última ejecución (2026-12-28, Bloque 0064): `TSC_EXIT=0`, `ESLINT_EXIT=0`,
  `BUILD_EXIT=0`, `GATE_BUILD_OK`.

## 3. Mapa corto de rutas

**Públicas / portal**
- `/login`, `/register`, `/legal/[slug]`
- `/inquire/[agenciaId]` — captación (diseño personalizable por agencia)
- `/client/[id]` — portal de propuesta y pago único (Server Component + service role)
- `/checkin/[token]` — pase de embarque con QR
- `/embed/disponibilidad` — widget embebible (flota / barco, `lang`, `agencia`, `empresa`)

**Dashboard (`/dashboard/*`, shell con menú por rol y tipo de empresa)**
- `/dashboard` (inicio), `acuerdos`, `admin` (usuarios, parámetros, auditoría, ARM),
  `boats` (+ `/dashboard/boats/[id]/ficha-vip`), `calendar`, `canales`, `capitan`,
  `clients`, `comisiones`, `config`, `extras`, `finanzas`, `leads`, `marketing`,
  `mecanico`, `operacion`, `payments`, `productos`, `proposals`, `rates`,
  `reports`, `reservations` (importador histórico + alta manual), `trabajadores`,
  `whatsapp`.

**API**
- Canales: `/api/canales/flota`, `/api/canales/ical/[token]`,
  `/api/canales/reservas` (webhook), `/api/canales/sincronizar`
- `/api/contratos/firmar`, `/api/cron/arm-emails`, `/api/generate-message`,
  `/api/generate-proposal`, `/api/reservas/extraer-pdf`, `/api/stripe/cobrar`,
  `/api/webhooks/stripe`, `/api/whatsapp/webhook`

**Middleware**: `proxy.ts` (guard de rutas por rol, cabeceras HTTP, `x-pathname`).

## 4. Mapa corto de tablas (59 en `public`)

- **Núcleo/tenant**: `empresas`, `usuarios`, `membresias`, `config_plataforma`,
  `registro_auditoria`, `notificaciones`, `publicaciones_marketing`.
- **Flota y disponibilidad**: `barcos`, `tarifas`, `temporadas`, `temporada_tramos`,
  `temporada_tramos_franjas`, `franjas_horarias`, `disponibilidad`,
  `config_armador`, `acuerdos_agencia`, `agencia_barco_media`,
  `barco_media_agencia`, `barco_incluidos`, `barco_historial_mecanico`,
  `barco_inventario_cierre`.
- **Comercial y comunicación**: `leads`, `clientes`, `propuestas`,
  `conversaciones`, `mensajes` (legacy), `whatsapp_conversaciones`,
  `whatsapp_mensajes`.
- **Reservas y cobros**: `reservas`, `pasajeros`, `pagos`, `reembolsos`,
  `lineas_reserva`, `propinas`, `comisiones`, `comision_abonos`,
  `politicas_cancelacion`, `reserva_contratos`, `contratos`,
  `solicitudes_deposito_broker`, `stock_paquete_base`.
- **Operación**: `asignaciones`, `reserva_tripulacion`, `reserva_checklist_items`,
  `cambios_operativos`, `tareas`, `incidencias`, `movimientos_historial`.
- **Equipo y finanzas**: `documentos_trabajador`, `dias_libres`,
  `metodos_cobro_trabajador`, `gastos_empresa`, `pagos_empleados`.
- **Proveedores / productos / canales**: `extras`, `productos_agencia`,
  `canales_api_keys`, `canales_feeds_ical`, `reservas_externas`.
- **Automatización**: `automatizaciones_log`.
- **Enums**: `boat_status`, `incident_status`, `payment_method`,
  `payment_status`, `payment_type`, `proposal_status`, `reservation_status`,
  `task_status`, `user_role`.
- **RPC públicas**: `reservar_tbc`, `liberar_tbc`, `liberar_tbc_expirados`,
  `liberar_tbc_externas_expiradas`, `barcos_disponibles`,
  `confirmar_pago_propuesta`, `desglose_propuesta`, `comisiones_ledger`,
  `asignar_trabajador`, `cobrar_saldo_manual`, `operacion_salidas`,
  `registrar_cancelacion`, `mi_contexto_empresas`, `vincular_perfil`,
  `saldo_pendiente_reserva`, `arm_detectar_alertas_operativas`.

## 5. Reglas permanentes

1. **Fuente de verdad única**: `docs/Boating-Ibiza-Especificacion-Funcional-v3.md`
   (solo las secciones § relacionadas con la tarea). Prohibido implementar desde
   `docs/archive/Boating-Ibiza-Resumen-Maestro-v2.md`.
2. **Sin importes ni porcentajes fijos en código**: todo lo configurable
   (tasa, comisiones, depósito, TBC, plantillas) se lee de
   `config_plataforma`, `config_armador` o `acuerdos_agencia`.
3. **Sincronización de tutoriales**: cualquier segmento, botón o flujo nuevo o
   modificado en `/dashboard/*` exige actualizar sus pasos en
   `utils/tutoriales-seccion.ts` (ES/EN) y su ancla `data-seccion-tour="..."`
   antes de cerrar el bloque.
4. **Convenciones de código**: Next.js App Router (Server Components por
   defecto); validación **Zod** en todos los inputs; **Server Actions** para
   mutaciones y API routes solo para webhooks y endpoints públicos/internos;
   tablas y columnas en **español snake_case**; `utils/database.types.ts`
   regenerado con `npm run db:types` cuando cambie el esquema (anotar antes
   `scripts/schema-snapshot.txt`).
5. **Ahorro de contexto**: no leer enteros `CONTEXT.md`,
   `docs/archivo/*`, `scripts/schema-snapshot.txt`,
   `utils/database.types.ts` ni `utils/tutoriales-seccion.ts`; usar búsqueda
   dirigida (`Select-String`, `search_codebase`) o rangos de líneas.
6. **Gate estándar**: `scripts/_gate-build.cmd` (tsc + eslint app utils + next
   build → `cierre-out.txt` con exit codes y `GATE_BUILD_OK`); se lanza
   desacoplado y se lee `cierre-out.txt` una sola vez. No cerrar bloque con
   errores ni avisos.
7. **Cierre de bloque/fase**: actualizar este `CONTEXT.md`, borrar temporales,
   `git add .`, `git commit` (etiqueta de fase o `feat(...)` del bloque) y
   `git push` (si falla el push, dejar el commit local y avisarlo).
8. **Estado de BD**: los cambios de esquema se aplican como migraciones
   numeradas (`supabase/migrations/NNNN_*.sql`) y se verifican en vivo.

## 6. Bloques recientes (`0050` en adelante)

- **Bloque 0068 — Depósito exacto del 30 % (sin recargo fijo de 20 €) y diálogo
  propio de cobro — 2026-12-28** (vigente; solo código de dashboard):
  - **`/dashboard/reservations`**: el cobro del depósito ya no suma el recargo
    fijo de 20 €. `importeDeposito(res)` devuelve `Math.round(total * 0.3 * 100)
    / 100`, es decir, exactamente el 30 % de `reservas.total_price` en la moneda
    de la reserva (`reservas.moneda`: EUR, USD o GBP). El pago se sigue
    registrando en `pagos` (`type: "deposito"`, `method: "stripe"`,
    `status: "completado"`) y la reserva pasa a `confirmada`; los avisos `toast`
    muestran el importe con `formatearMoneda` (`app/client/[id]/formato.ts`).
  - **Modal propio (`app/dashboard/components/ModalConfirmarCobro.tsx`, nuevo)**:
    sustituye a `window.confirm` en el botón «Depósito» y en el cobro del saldo
    pendiente. `role="dialog"` + `aria-modal` con `aria-labelledby` /
    `aria-describedby`, foco inicial en «Cancelar», cierre con `Escape` o clic en
    el fondo (salvo mientras envía), «Confirmar cobro» con `aria-busy` y
    deshabilitado mientras la petición está en vuelo, y tarjeta con el **importe
    exacto** y la **moneda** normalizada (EUR/USD/GBP). El botón «Depósito»
    lleva el anclaje `data-seccion-tour="cobro-deposito"` y el diálogo
    `data-seccion-tour="modal-cobro"`.
  - **`utils/i18n.ts`**: claves nuevas `cobro.titulo-deposito`,
    `cobro.titulo-saldo`, `cobro.detalle-deposito`, `cobro.detalle-saldo`,
    `cobro.importe`, `cobro.moneda`, `cobro.confirmar`, `cobro.enviando` y
    `cobro.cancelar` en ES y EN.
  - **Tutoriales (`utils/tutoriales-seccion.ts`)**: paso nuevo `cobro-deposito`
    («Cobrar depósito del 30 % (sin recargos)») en la guía de
    `/dashboard/reservations`.
  - **Nota**: siguen con `window.confirm` otros flujos no tocados (eliminar
    barco, API keys, feeds iCal, cobros de capitán/operación, cancelación de
    reserva, extras, finanzas, leads, marketing, tarifas y trabajadores).
  - **Cierre**: gate `scripts/_gate-build.cmd` en verde (`GATE_BUILD_OK`).
- **Bloque 0067 — Acuerdos de agencia firmados con depósito, historial completo
  del cliente y agente/responsable visible — 2026-12-28** (vigente; solo datos
  de `acuerdos_agencia` en `yxlciorjqvbsfzbhtrkm` + código de dashboard):
  - **Datos (`acuerdos_agencia`)**: los 5 acuerdos de las agencias de THE TRIBE
    (Joel VIP, Request Ibiza, Theo Hughes, Concierge Club, The Ibiza Social
    Club) quedan **firmados por las dos partes** (`firmado_agencia_el`,
    `firmado_agencia_por`, `firmado_armador_el`, `firmado_armador_por`) y con
    `puede_cobrar_deposito = true`. La escritura se hizo con
    `set local role service_role` porque el trigger `trg_proteger_firmas_acuerdo`
    bloquea `firmado_*` para cualquier otro rol. Queda `pendientes = 0`; el
    acuerdo «Marc ↔ IMA Club» está fuera de alcance y no se tocó.
  - **`utils/agente.ts` (nuevo)**: no existe columna `agente`; se deduce por capas
    con `resolverAgente({ agenciaPropuestaId, agenciaClienteId, notas,
    empresasPropias, nombresEmpresas })`: (1) campo `agente` de
    `notas_especiales` / `notas_migracion` de las reservas históricas
    (`agenteDeNotas`, vía `parsearCamposNota`), (2) `propuestas.agencia_id` o
    `clientes.agencia_propietaria_id` cuando es agencia colaboradora, (3) cartera
    directa. `limpiarNombreAgente` descarta rellenos del importador (`N/A`,
    `ninguno`, `-`…). Las empresas propias nunca se pintan como agente.
    Devuelve `AgenteResuelto = { origen: "notas" | "agencia" | "directo",
    nombre: string | null }`.
  - **`app/dashboard/components/AgenteBadge.tsx` (nuevo)**: pastilla ámbar
    (`notas`), violeta (`agencia`) o esmeralda (`directo`), con
    `data-seccion-tour` propio y `title` traducido (`agente.titulo-*`).
  - **`utils/i18n.ts`**: `tabla.agente` («Agente» / «Agent») y
    `agente.titulo-notas | titulo-agencia | titulo-directo` en ES y EN.
  - **`/dashboard/clients`**: nueva columna **Agente** (cabecera, celda,
    `colSpan` 4→5 en carga/vacío); `AgenteBadge` en la cabecera del modal y en
    cada reserva del historial; el modal lista **todas** las reservas del
    cliente, incluidas las `es_historica = true`, con barco, insignia «Histórica»,
    fecha, franja, importe en su divisa (`importeLegible`) y agente. Las reservas
    se descargan paginadas en lotes de 1000 sin `.in("cliente_id", …)` (PostgREST
    no admite 1.400+ ids en la URL) y se filtran en memoria; `empresas` se carga
    siempre para resolver nombres de agencia.
  - **`/dashboard/proposals`**: nueva columna **Agente** (cabecera, celda,
    `colSpan` 6→7), alimentada con `propuestas.agencia_id`; aplica igual a las
    propuestas en TBC.
  - **`/dashboard/reservations`**: nueva columna **Agente** en la tabla operativa
    y en el archivo histórico (cabecera, celda, `colSpan` 6→7), agente en la
    ficha de detalle y `clientes (…, agencia_propietaria_id)` en los dos selects.
    En el archivo el agente ya no se repite en el resumen de cliente: tiene
    columna propia.
  - **Tutoriales (`utils/tutoriales-seccion.ts`)**: pasos nuevos
    `agente-cliente`, `agente-historial-cliente`, `agente-propuesta`,
    `agente-reserva`, `agente-historica` y `agente-detalle-reserva`, y textos
    actualizados de `historial-cliente`, `tabla-propuestas`, `tabla-reservas` y
    `archivo-anual-reservas`.
  - **Cierre**: gate `scripts/_gate-build.cmd` en verde (`GATE_BUILD_OK`).
- **Bloque 0066 — Alta real de managers de THE TRIBE y brokers/agencias con
  acuerdo de agencia — 2026-12-28** (vigente; solo datos en
  `yxlciorjqvbsfzbhtrkm`, sin cambios de código):
  - **Managers de THE TRIBE** (`usuarios.role` y `membresias.puesto`, empresa
    `THE TRIBE`): Emily Chapman `emily@thetribetravelcompany.com` (+447825575227,
    `coordinador` / `coordinador de oficina`), Marc Riera Ribas
    `marcrieraribas2014@gmail.com` (+34653482363, `armador` / `armador`) y Maria
    Ferrer `mffinterior@gmail.com` (+34692229471, `coordinador` /
    `coordinador de oficina`). Los tres llevan `permisos = {}` y están activos.
  - **Empresas de agencia nuevas** (`tipos = {agencia}`, `nivel_agente = 'simple'`):
    Concierge Club (Charlie, `info@conciergeclub.global`, +447825501454),
    Request Ibiza (Dale Woodward, `bookings@requestibiza.com`, +34603238172),
    Theo Hughes (`ibiza.native02@gmail.com`, +34644609559) y The Ibiza Social
    Club (`theibizasocialclub@gmail.com`, +447575373375). Un único usuario por
    empresa con `puesto = 'coordinador'`, `role = 'agencia'`; el teléfono vive en
    `usuarios.phone`.
  - **Acuerdos de agencia nuevos con THE TRIBE** en `acuerdos_agencia`, **sin
    firmar** (`firmado_*` NULL: el trigger `trg_proteger_firmas_acuerdo` solo
    admite firma con `service_role`, así que se firman desde
    `/dashboard/acuerdos`): `flota_completa = true`, `barcos` NULL,
    `pct_comision = 15`, `base_comisionable = 'solo_barco'`,
    `conceptos_excluidos = {combustible, extras}`, `puede_cobrar_deposito = false`
    y `condiciones_texto` copiado literal del acuerdo THE TRIBE ↔ Joel VIP.
  - **Creación técnica**: `auth.users` insertado por SQL con
    `extensions.crypt(pwd, extensions.gen_salt('bf'))`, `email_confirmed_at = now()`,
    `raw_app_meta_data = {provider: email, providers: [email]}` y
    `raw_user_meta_data` con `sub`, nombres y `role`; `auth.identities` con
    `provider = 'email'` y `provider_id = id` (columna `email` es generada). El
    trigger `on_auth_user_created` creó las 7 filas de `public.usuarios` y después
    se rellenó `phone` con `UPDATE`. Verificado con login real contra
    `/auth/v1/token?grant_type=password`: los 7 devuelven `access_token`.
  - **Contraseñas**: cada usuario tiene una contraseña temporal aleatoria (≥ 10
    caracteres, mayúscula, minúscula, número) entregada aparte por el responsable;
    no se versiona. La app no tiene flujo de «he olvidado mi contraseña», así que
    cada persona debe cambiarla en `/dashboard/config`.
- **Bloque 0065 — Contrato legal por barco (0060), datos fiscales reales de
  THE TRIBE y textos de los contratos `.docx` — 2026-12-28** (vigente; migración
  `0060` aplicada en `yxlciorjqvbsfzbhtrkm`):
  - **`supabase/migrations/0060_barco_contrato_texto.sql`**: `ALTER TABLE
    public.barcos ADD COLUMN IF NOT EXISTS contrato_texto text` + comentario de
    columna. Snapshot y `utils/database.types.ts` regenerados con
    `node scripts/generate-db-types.mjs` (59 tablas, 9 enums, 114 relaciones,
    17 funciones).
  - **`utils/contrato-capitan.ts`**: nuevo `resolverContratoBarco(admin,
    barcoId)` → `{ texto, armadorId }`: usa `barcos.contrato_texto` cuando tiene
    texto (≥ 20 caracteres) y, si no, la plantilla general del armador dueño del
    barco (`barcos.empresa_id` → `config_armador.plantilla_contrato`).
    `resolverPlantillaContrato` se mantiene como fallback del armador;
    `resolverArmadorReserva` desaparece. Consumidores:
    `app/api/contratos/firmar/route.ts` (el `armadorId` del historial sale ahora
    del barco) y `app/client/[id]/page.tsx`.
  - **Datos legales cargados en BD** (`empresas` de THE TRIBE: razón social, CIF
    y dirección fiscal reales tomados de la tarjeta de identificación fiscal y
    de los propios contratos; `config_armador.plantilla_contrato` regenerada
    como plantilla general con los huecos de nombre de barco, matrícula y
    aforo) y **`barcos.contrato_texto`** con el texto legal de cada
    embarcación (7 contratos de THE TRIBE + el del barco de Marc Riera Ribas):
    Bitpi · Quicksilver 755, De Antonio D50 Coupé, FIM 340 Regina,
    Saxdor 400 GTO, Scan Marine F35, Solé SP35, THUNDER (histórico) y
    Saxdor Blue (empresa `Marc`). Ni los textos ni los datos fiscales se
    versionan en el repo.
  - Los barcos activos sin contrato propio (Aquila 36 Sport, De Antonio D36
    Open, Four Winns H6 OB, Quicksilver 875 I/II/III, Saxdor 400 GTS I/II…)
    siguen usando la plantilla general del armador.
- **Bloque 0064 — Organización dinámica por años (0059) y tarjetas limpias en
  años históricos — 2026-12-28** (vigente; migración `0059` aplicada en
  `yxlciorjqvbsfzbhtrkm`):
  - **`supabase/migrations/0059_anios_reservas.sql`**: función de lectura
    `public.anios_reservas()` → `(anio int4, es_historica bool)` (STABLE,
    invoker → respeta la RLS de `reservas`; `REVOKE … FROM PUBLIC, anon` +
    `GRANT EXECUTE TO authenticated`). Devuelve 2023-2025 histórico, 2026
    (operativo + histórico) y 2027. Snapshot y `utils/database.types.ts`
    regenerados con `npm run db:types`.
  - **`utils/anios-operativos.ts`**: `anioActual()`,
    `construirAniosDisponibles()`, `obtenerAniosDisponibles(supabase)`,
    `rangoDeAnio()`, `rangoDeAnios()`, `esAnioArchivo()`. Los años salen de BD y
    siempre se unen el año calendario actual y el siguiente (2028, 2029… sin
    tocar código).
  - **`utils/notas-historicas.ts`**: `parsearCamposNota()` (trocea
    `notas_especiales` + `notas_migracion` `clave: valor · …` con etiqueta
    legible) y `normalizarBusqueda()`.
  - **`/dashboard/reservations`**: por defecto `Operativas` (`es_historica =
    false` del año operativo elegido, filtrado por fecha en la consulta) con
    selector de año dinámico y sin toggle de calendario en el archivo; vista
    `Archivo histórico` con filtro rápido `Todos / 2026 / 2025 / 2024 / 2023…`
    (años con históricas), búsqueda libre por cliente, barco, agente, ocasión,
    extras, IVA/combustible, bebidas, depósito/saldo… (descarga paginada en
    lotes de 500: PostgREST corta en 1.000 y el archivo tiene 1.610) y ficha
    completa del PDF en el detalle (sin pestañas de pasajeros/contrato/QR).
    Anclas `archivo-anual-reservas`, `archivo-historico-reservas`,
    `ficha-historica`; 14 claves i18n nuevas ES/EN.
  - **`/dashboard/finanzas`**: selector de año dinámico (`Todos (2023–2027)` con
    rango calculado desde el helper) y, en años de archivo (anteriores al año
    actual), solo las tarjetas KPI con registros reales (comisiones, gastos y
    pagos a empleados se ocultan si están a 0,00 €) con subtítulo «Resumen del
    periodo · Archivo histórico · sin contabilidad de gastos/nóminas cargada
    para este año»; el año actual y los futuros mantienen todas las tarjetas.
    Ancla nueva `resumen-finanzas`.
  - **Tutoriales** (`utils/tutoriales-seccion.ts`, ES/EN): paso nuevo
    `archivo-anual-reservas` y `tabla-reservas` matizado; paso nuevo
    `resumen-finanzas` y `filtros-finanzas` con años dinámicos.
  - **Gate** (2026-12-28): `scripts/_gate-build.cmd` → `TSC_EXIT=0`,
    `ESLINT_EXIT=0`, `BUILD_EXIT=0`, `GATE_BUILD_OK`.
- **Bloque 0063 — Importación de las 1.610 reservas históricas en PDF
  (2023-2026) y marca `barcos.es_historico` — 2026-12-28** (vigente; migración
  `0058` aplicada en `yxlciorjqvbsfzbhtrkm`):
  - **Datos importados** (el script de importación no se versiona: maneja datos
    personales y la carpeta origen de PDFs no se toca): **1.610 reservas** con
    `es_historica = true`, `origen_registro = 'pdf_historico'`,
    `archivo_origen_hash` único (1.610 hashes distintos), `moneda = 'EUR'` y
    `total_price` numérico (8 filas sin importe → `0`). Reparto por año: 2023 =
    226 · 2024 = 457 · 2025 = 464 · 2026 = 463 (rango 2023-04-21 →
    2026-10-13). Estados: 1.252 `completada` · 358 `pagada`. Franjas canónicas:
    Sunset 493 · Full Day Tarde 422 · Afternoon 361 · Full Day Mañana 250 ·
    Morning 57 · Formentera 27.
  - **Altas asociadas**: **1.397 clientes** (`proveniencia =
    'importacion_historica_pdf'`) y **69 barcos nuevos** con `activo = false`,
    `es_historico = true`, `precio_base = 0`, `modalidad_tarifa =
    'pendiente_confirmar'`, `estado_flota = 'fuera_de_servicio'` y
    `descripcion = 'Barco historico: alta automatica al importar las reservas
    en PDF 2023-2026.'`. Los 5 barcos demo dados de baja en 0061 (Bitpi, Fjord
    44, Pardo 38, Pershing 5X, VanDutch 40) siguen `es_historico = false`
    (sostienen reservas históricas pero son flota real). THE TRIBE queda con 19
    barcos comerciales + 69 históricos.
  - **`supabase/migrations/0058_barcos_es_historico.sql`** (aplicada):
    `barcos.es_historico boolean NOT NULL DEFAULT false` + `COMMENT` + `UPDATE`
    de los 69 barcos del importador (idempotente; `ADD COLUMN IF NOT EXISTS`).
    `scripts/schema-snapshot.txt` y `utils/database.types.ts` regenerados con
    `npm run db:types` (el snapshot incorpora también las columnas
    `embarque_*` de la 0057, que se le habían quedado fuera).
  - **Fuera de la operación diaria** con `.eq('es_historico', false)`:
    `/dashboard/boats` (tabla de flota), `/dashboard/calendar` (`fetchBoats`),
    alta manual de reserva (`AltaReservaManual`), `/dashboard/proposals` +
    `PresentacionFlota`, `/dashboard/acuerdos` (selector de barcos),
    `/dashboard/canales` y `/dashboard/finanzas` (selector de barco).
    `/dashboard/rates` y `/dashboard/marketing` ya filtraban `activo = true`.
    Las reservas históricas siguen visibles con «Incluir históricas» en
    finanzas.
  - **Tutorial**: el paso `tabla-flota` de `/dashboard/boats` (ES/EN) explica
    que los barcos históricos no se listan.
  - **Seguridad**: la carga masiva se hizo con una función temporal
    `public.tmp_import_historicos(token, jsonb)` (`security definer`) que se
    **eliminó con `DROP FUNCTION`** al acabar; no queda ningún objeto con token
    ni RPC abierta en la base.
  - **Verificado por SQL tras la importación**: 1.610 reservas históricas,
    todas de THE TRIBE (0 de otro inquilino), 0 con `cliente_id` nulo, 0
    `barco_id` de otro inquilino, 0 `clave_franja` fuera de `franjas_horarias`,
    1.610 hashes distintos, 69 barcos históricos y 0 choques de nombre con la
    flota comercial.
- **Bloque 0062 — Punto de embarque por barco en el pase QR (0057) —
  2026-12-28** (vigente; migración `0057` aplicada en `yxlciorjqvbsfzbhtrkm`):
  - **`supabase/migrations/0057_punto_embarque_barco.sql`**: columnas
    `barcos.embarque_direccion`, `embarque_lat`, `embarque_lng` y
    `embarque_maps_url`; backfill del punto de embarque de la flota THE TRIBE
    (Club Nàutic Sant Antoni de Portmany, resuelto desde el enlace corto que usa
    la operación) solo en barcos activos que aún no tuvieran dirección —
    verificado en vivo: 14/14 activos con dirección y coordenadas.
  - **`utils/punto-embarque.ts`**: `normalizarPuntoEmbarque`, `urlMapaEmbed`,
    `urlMapaAbrir`, el schema zod (`puntoEmbarqueSchema`) y el tipo
    `PuntoEmbarqueInput` que consume la server action.
  - **UI**: `FichaBarcoPanel` con el bloque desplegable «Punto de embarque»
    (`data-seccion-tour="punto-embarque"`) y vista previa del mapa mientras se
    escribe; `app/actions/ficha-barco.ts` valida con el schema y exige que la
    empresa activa sea la armadora. `/checkin/[token]` pinta dirección, mapa
    embebido y botón «Abrir en Google Maps» (solo si hay datos) con el ancla
    `data-seccion-tour="punto-embarque"`.
  - **Tutorial**: paso `punto-embarque` en `/dashboard/boats`
    (`utils/tutoriales-seccion.ts`, ES/EN), anclado a «abrir ficha del barco».

- **Bloque 0061 — Flota oficial 2027 de THE TRIBE cargada en Supabase (solo
  datos, sin cambios de código) — 2026-12-28** (vigente;
  `yxlciorjqvbsfzbhtrkm`): carga idempotente en una única transacción
  (`BEGIN … COMMIT`, ejecutada dos veces con conteos idénticos) desde
  `docs/datos/flota-the-tribe-2027.md`:
  - **14 barcos** activos en la empresa THE TRIBE (`630559ef-…`): Bitpi ·
    Quicksilver 755, Four Winns H6 OB, Quicksilver 875 I/II/III, FIM 340
    Regina, Solé SP35, Scan Marine F35, De Antonio D36 Open, Saxdor 400
    GTO/GTS I/GTS II, Aquila 36 Sport y De Antonio D50 Coupé.
    `activo = true` (la columna real es `activo`, no `is_active`),
    `capacidad`, `precio_base` = Half Day Baja, `modalidad_tarifa =
    'todo_incluido'`, `estado_flota = 'operativo'`, `descripcion` (puerto base
    Sant Antoni · Ibiza + ruta local Costa oeste) y `ficha_extendida`
    (`puerto_base`, `amenidades`, `incluye`, `rutas_combustible`) +
    `experiencias`.
  - **5 demo desactivados** (sin borrar, para no romper FK históricas):
    Bitpi, Fjord 44, Pardo 38, Pershing 5X, VanDutch 40 → `activo = false`.
    Otros inquilinos (Marc, THE TRIBE (Prueba), agencias) no se tocan.
  - **5 incluidos gratuitos** de THE TRIBE (`price = 0`, `es_gratuito = true`,
    `is_active = true`): Patrón · Combustible estándar ruta local · Toallas ·
    Paddle surf y snorkel · Pack estándar de cortesía (24 cervezas, 4 botellas
    de vino, 1 botella de cava, refrescos y agua); **70 filas** en
    `barco_incluidos` (14 × 5).
  - **112 tarifas** (14 barcos × 2 temporadas × 4 salidas). `price` = tarifa
    base (Half Day / Full Day) y `discount_pct` = 10 en `Morning Trip / Early
    Riser` y `Morning Full Day` (`0` en `Half Day / Medio día` y `Full Day /
    Día completo`), de modo que `price − price × discount_pct/100` reproduce
    exactamente los precios oficiales del documento (verificado: 112/112, 0
    descuadres, 0 descuentos erróneos). `route` = nombre de la salida; la BD
    queda con 176 tarifas (las 64 restantes son de barcos demo/otros
    inquilinos).
  - **Verificado en vivo tras el COMMIT**: 14 activos + 5 desactivados = 19
    barcos THE TRIBE; 5 extras gratuitos; 70 `barco_incluidos` (101 en total);
    112 tarifas de la flota oficial (176 en total).
- **Bloque 0060 — Solo dos temporadas (Alta y Baja) y tarifas agrupadas por
  barco con edición inline — 2026-12-28** (vigente; migración `0056` aplicada
  en Supabase):
  - **`0056_temporadas_alta_baja.sql`** (aplicada en `yxlciorjqvbsfzbhtrkm`):
    deja `temporadas` con **exactamente dos** filas — Alta (`cccc…`,
    2027-06-01 → 2027-09-30) y Baja (`aaaa…`, 2026-10-01 → 2027-05-31) —,
    reasigna las tarifas de las temporadas eliminadas (`Media`, `Baja 2`) a
    Baja respetando la clave única
    `rates_unique_key (barco_id, temporada_id, duracion_horas, route)` y borra
    el resto (`temporada_id` FK `ON DELETE CASCADE`). Verificado en vivo:
    2 temporadas y 32 tarifas (16 por temporada). `temporada_tramos` es ajeno a
    esta migración y no se toca.
  - **`utils/pricing.ts`**: nuevo `fechaEnTemporada(dateStr, temporada)` que
    compara **día/mes** (soporta rangos que cruzan el año, como Baja
    10-01 → 05-31), de modo que los rangos guardados con años heredados se
    repiten cada año. `findApplicableRate` lo usa en lugar de comparar fechas
    completas; todos los consumidores (`proposals`, `leads`,
    `ConvertirPropuestaDrawer`, `utils/canales-sincronizacion.ts`,
    `/api/canales/flota`) ya pasaban por `findApplicableRate`.
  - **`app/actions/tarifas.ts`** (nuevo): `actualizarTarifa({ tarifaId,
    precioBase, descuento, precioFinal? })` con Zod, `obtenerContextoSesion()`,
    exige empresa `armador` (o admin de plataforma) + `contextoPuedeMutarFinanzas`,
    comprueba que el barco es de la empresa activa, recalcula `discount_pct`
    cuando el precio final tecleado no cuadra con base − descuento, guarda
    `price` y `discount_pct` y revalida `/dashboard/rates` y
    `/dashboard/proposals`. Devuelve `ResultadoAccion<TarifaActualizada>`.
  - **`app/dashboard/rates/page.tsx`**: temporadas solo Alta (rojo) y Baja
    (verde) sin alta/baja de temporadas (solo fechas, `handleSaveSeason` ya no
    inserta); sección de tarifas rehecha como **acordeón de una tarjeta por
    barco** (`grupos` ordenado temporada → duración → ruta), con inputs
    numéricos inline de precio base, descuento % y precio final que se
    recalculan entre sí, botón «Guardar» (solo activo si hay cambios) y
    «Eliminar». Anclas nuevas: `editar-tarifa-inline` (primera fila del primer
    barco) y `data-tour-abrir-barco` en las cabeceras cerradas.
  - **Tutoriales** (`utils/tutoriales-seccion.ts`, ES/EN): sección
    `/dashboard/rates` reescrita para dos temporadas + acordeón por barco;
    nuevo paso `editar-tarifa-inline` con `prepararSelector`
    `[data-tour-abrir-barco="true"]` (abre el primer barco antes de enfocar).
  - **`scripts/seed-the-tribe-demo.sql`**: comentarios y sección 5 pasan a dos
    temporadas (Baja 85 % / Alta 125 %); ya no referencia `bbbb…` ni `dddd…`.
  - **Gate** (2026-12-28): `scripts/_gate-build.cmd` → `TSC_EXIT=0`,
    `ESLINT_EXIT=0`, `BUILD_EXIT=0`, `GATE_BUILD_OK`.
- **Bloque 0059 — Causa real del `Minified React error #441`: constantes
  exportadas desde un módulo `'use server'` — 2026-12-24** (vigente):
  - **Causa raíz** (el Bloque 0058 quitó `cache()`, pero el error seguía): la
    página `app/dashboard/finanzas/page.tsx` es `"use client"` e importaba
    `CATEGORIAS_GASTO` y `TIPOS_PAGO_EMPLEADO` de `app/actions/finanzas.ts`, que
    es `'use server'`. Un módulo `'use server'` **solo puede exportar funciones
    asíncronas**: Next compilaba esas constantes como *server references*
    (`createServerReference(..., "CATEGORIAS_GASTO")`) también en el chunk de
    servidor, así que `CATEGORIAS_GASTO.map(...)` del render lanzaba
    `TypeError: CATEGORIAS_GASTO.map is not a function` durante el SSR y React
    lo propagaba al cliente como `Minified React error #441`.
  - **Nuevo `utils/finanzas.ts`** (módulo neutro, sin `'use server'`):
    `CATEGORIAS_GASTO`, `TIPOS_PAGO_EMPLEADO`, `ESTADO_PAGO_EMPLEADO` y sus
    tipos `CategoriaGasto`, `TipoPagoEmpleado`, `EstadoPagoEmpleado`.
  - **`app/actions/finanzas.ts`**: ya solo exporta Server Actions async; importa
    los catálogos de `@/utils/finanzas` para los `z.enum(...)`.
  - **`app/dashboard/finanzas/page.tsx`**: importa constantes y tipos desde
    `@/utils/finanzas`; el `catch` de `cargar()` registra `console.error("[finanzas]", fallo)`.
  - **Fuera `cache()` de React en todo `app`/`utils`**: `utils/sesion-servidor.ts`
    elimina `import { cache } from 'react'` y la variante memoizada
    `obtenerContextoSesionLectura`; `resolverContextoSesion()` es la **única**
    implementación. La usan ahora los Server Components
    (`app/dashboard/page.tsx`, `app/dashboard/admin/page.tsx`,
    `app/dashboard/admin/layout.tsx`, `app/dashboard/mecanico/page.tsx`,
    `app/dashboard/boats/[id]/ficha-vip/page.tsx`) y
    `verificarAccesoRuta()` / `obtenerContextoConGuard()` en
    `app/actions/sesion.ts`.
  - **Gate**: `scripts/_gate-build.cmd` → `TSC_EXIT=0`, `ESLINT_EXIT=0`,
    `BUILD_EXIT=0`, `GATE_BUILD_OK`.
- **Bloque 0058 — Fix `Minified React error #441` en `/dashboard/finanzas`
  (sesión sin `cache()` en Server Actions) — 2026-12-24** (vigente):
  - **Causa**: el commit `50a3b34` envolvió en `cache()` de React
    `obtenerContextoSesion()` (`app/actions/sesion.ts`, vía
    `contextoDeLaPeticion = cache(resolverContextoSesion)`) y `createClient`
    (`utils/server.ts`). `cache()` solo es válido dentro de un render de
    servidor: al abrir `/dashboard/finanzas` (página `"use client"` que llama a
    la Server Action `obtenerContextoSesion()` en su `useEffect`) y en cualquier
    mutación (`app/actions/finanzas.ts` y resto) la función memoizada se
    ejecutaba fuera de un render y React lanzaba `Minified React error #441`.
  - **Nuevo `utils/sesion-servidor.ts`** (`import 'server-only'`): aloja la
    función base `resolverContextoSesion()` **sin `cache()`** (la que invocan
    Server Actions, mutaciones, Route Handlers y componentes `"use client"`) y
    expone `obtenerContextoSesionLectura = cache(resolverContextoSesion)` para
    lectura **solo** en Server Components (`layout.tsx` / `page.tsx`).
  - **`app/actions/sesion.ts`**: `obtenerContextoSesion()` delega en la base sin
    `cache()` (la usan `app/actions/*`, `app/api/**` y los clientes
    `"use client"`); `verificarAccesoRuta()` y `obtenerContextoConGuard()` —solo
    invocadas por `layout.tsx`— leen con `obtenerContextoSesionLectura()`;
    `obtenerAccesoFichaVip()`, `obtenerAccesoWhatsapp()` y
    `obtenerAccesoVisibilidadFlota()` (llamadas desde `proposals/page.tsx`,
    `clients/page.tsx` y `reservations/page.tsx`, todas `"use client"`) siguen
    con la base sin `cache()`.
  - **`utils/server.ts`**: `createClient()` vuelve a ser una función normal
    **sin `cache()`** (la usan todas las Server Actions y mutaciones).
  - **Server Components** que leen sesión pasan a `obtenerContextoSesionLectura`:
    `app/dashboard/page.tsx`, `app/dashboard/admin/page.tsx`,
    `app/dashboard/admin/layout.tsx`, `app/dashboard/mecanico/page.tsx` y
    `app/dashboard/boats/[id]/ficha-vip/page.tsx` (comparten la lectura
    memoizada con `obtenerContextoConGuard()` del layout del dashboard).
  - **Gate**: `scripts/_gate-build.cmd` → `TSC_EXIT=0`, `ESLINT_EXIT=0`,
    `BUILD_EXIT=0`, `GATE_BUILD_OK`.
- **Bloque 0057 — Desbloqueo de `/dashboard/finanzas`, caché de sesión, carga
  paralela del dashboard y fix crítico de los triggers de historial/checklist —
  2026-12-23** (vigente; migración `0055` aplicada en Supabase):
  - **Cuelgue infinito de `/dashboard/finanzas`**: `cargar()` en
    `app/dashboard/finanzas/page.tsx` hacía `await` de varias consultas sin
    `try/catch`, así que cualquier error (o la consulta de `usuarios`) dejaba
    `cargando = true` para siempre y la pantalla en «Cargando…».
    Ahora todo el cuerpo va en `try/catch/finally` con `setCargando(false)` en
    el `finally`; `usuarios` se suma al `Promise.all` principal; los `error` de
    PostgREST se acumulan en `setError`; `Gasto`/`PagoEmpleado` se tipan con
    `Pick<>` (ya no `select('*')`); se distingue sesión caducada de falta de
    permiso; bloque `avisoError` con `role="alert"` y botón «Reintentar»
    (ancla `data-seccion-tour="reintentar-finanzas"`, presente en la rama sin
    permiso y en la principal). El botón hace `setCargando(true)` antes de
    relanzar `cargar()` para que el spinner se vea durante la recarga.
  - **Caché por petición** *(retirada en el Bloque 0058 por el React error
    #441)*: `app/actions/sesion.ts` separó `resolverContextoSesion()` de
    `contextoDeLaPeticion = cache(resolverContextoSesion)` y `utils/server.ts`
    envolvió `createClient` en `cache()`. Ese `cache()` rompía las Server
    Actions lanzadas desde componentes `"use client"`.
  - **Carga paralela del dashboard**: `app/dashboard/page.tsx` lanza todas sus
    consultas en un solo `Promise.all` y se añade `app/dashboard/loading.tsx`
    (esqueleto inmediato en la navegación).
  - **Pass de rendimiento en loaders cliente** (sin `select('*')` en las cargas
    principales y `setLoading(false)` garantizado con `finally`):
    `clients/page.tsx` (columnas explícitas en `clientes`, `empresas` dentro de
    la ronda principal), `reservations/page.tsx` (`Payment` → `Pick<pagos>` con
    `reserva_id|status|amount`, `empresas` en el `Promise.all`),
    `proposals/page.tsx` (`empresas` en el `Promise.all` + `try/catch/finally`),
    `calendar/page.tsx` (`fetchBoats` con `try/catch/finally`).
  - **Tutorial sincronizado**: paso `reintentar-carga` (ES/EN) en la sección
    `/dashboard/finanzas` de `utils/tutoriales-seccion.ts`; sin
    `prepararSelector` porque el ancla solo existe cuando hay error (comentario
    en el propio archivo).
  - **FIX CRÍTICO DE BD — `0055_fix_guards_es_historica_multitabla.sql`**: la
    `0052` dejó en `private.fn_movimiento_historial()` y
    `private.fn_sync_checklist_reserva()` el guard
    `if tg_table_name = 'reservas' and coalesce(new.es_historica, false)`. Ambas
    funciones son **multi-tabla** (triggers en `reservas`, `pagos`,
    `comisiones`, `comision_abonos` y `reservas`, `lineas_reserva`), y en
    PL/pgSQL `new.es_historica` se compila contra la tabla que dispara el
    trigger: en el resto de tablas abortaba con
    `42703 record "new" has no field "es_historica"`. Consecuencia real:
    **fallaban** `INSERT INTO pagos` (cobrar depósito/saldo),
    `comisiones`, `comision_abonos` y `lineas_reserva` (añadir extras). La
    `0055` sustituye el acceso directo por
    `coalesce((to_jsonb(new) ->> 'es_historica')::boolean, false)`, seguro en
    cualquier tabla, y actualiza los `COMMENT`. Lo detectó la verificación SQL
    del flujo; el gate de build no lo ve.
  - **Verificación en vivo del flujo (Supabase MCP, `BEGIN…ROLLBACK`, nada
    persistido)** — todos los chequeos en verde: propuesta de agencia sobre
    barco de Marc + TBC viva y TBC caducada (1/1), `reservas_externas`
    (`origen = webhook`, `estado = tbc`) enlazada a la propuesta con
    `moneda = GBP`, alta manual 2027 + `reserva_contratos` con
    `firmado_externamente = true` + `pagos` → **1 pago y 2 movimientos de
    historial** (antes el `INSERT` en `pagos` abortaba), reserva histórica 2024
    con **0 movimientos y 0 checklist items** (guard 0052 sigue cumpliendo),
    ingresos 2027 = 1800, históricas 2024 = 1 fila / 2500, gasto julio 2027 en
    `gastos_empresa` (importe 120.50), flota del armador = 8 barcos,
    `comisiones_ledger()` ejecuta sin error.
- **Bloque 0056 — Alta manual e importación con service role de punta a punta y
  gate de armador sin depender de la empresa activa — 2026-12-23**
  (vigente; migración `0054` aplicada en Supabase):
  - **Causa raíz del `42501` que seguía viendo Marc**: `public.reservas` tiene
    el trigger `trg_checklist_sync_reserva` → `private.fn_sync_checklist_reserva()`
    (NO `SECURITY DEFINER`), que llama dentro a
    `private.sincronizar_checklist_reserva(NEW.id)`. `service_role` no tenía
    `USAGE` sobre el esquema `private` (solo `authenticated`), así que el INSERT
    con `createAdminClient()` fallaba con `42501` («permission denied for schema
    private») y `mensajeReserva` lo traducía a «No tienes permiso para escribir
    reservas en esa flota.».
  - `supabase/migrations/0054_private_service_role_grants.sql` (aplicada por MCP
    como `private_service_role_grants`): `GRANT USAGE ON SCHEMA private TO
    service_role` + `GRANT EXECUTE` en `private.fn_sync_checklist_reserva()`,
    `private.fn_movimiento_historial()` y `public.fn_registrar_auditoria()`.
    Verificado en vivo con un INSERT de prueba como `service_role` en `reservas`
    (`es_historica = false`) en transacción con `ROLLBACK`: sin `42501`.
  - `app/actions/reservas-historicas.ts`: ya **no** usa `createClient()`; el
    flujo completo (lectura de `barcos`, `clientes` lectura y alta,
    `cargarMapasClientes`, choques, `disponibilidad`, `reservas`,
    `reserva_contratos` y rollbacks) va con `createAdminClient()` tras el gate.
    `puedeEscribirEnBarco` = admin de plataforma o **cualquier miembro activo de
    la empresa dueña del barco** (`esMiembroActivoDe(contexto,
    barco.empresa_id)`), sin exigir `barcos.empresa_id === empresaActivaId`
    (barco sin empresa dueña: solo admin o armador en modo flota global);
    `puedeGestionarFlota` admite a cualquier miembro activo. Se elimina el
    bloqueo «Solo puedes crear reservas en los barcos de tu empresa activa» y el
    cliente nuevo se cuelga de `barcos.empresa_id` (fallback `empresaActivaId`).
    Mensaje de importación: «no tienes permiso para importar reservas en ese
    barco».
  - Gate: `TSC_EXIT=0`, `ESLINT_EXIT=0`, `BUILD_EXIT=0`, `GATE_BUILD_OK`
    (2026-12-23 22:03:44).
- **Bloque 0054 — Catálogo completo de reservas en flota y recálculo de precio
  en servidor — 2026-12-23** (vigente, sin migración):
  - `GET /api/canales/flota` (`app/api/canales/flota/route.ts`): por cada barco
    activo devuelve `id`, `nombre`, `capacidad`, `modalidad_tarifa`, `imagenes`
    (alias `fotos`), `ficha_extendida` (normalizada con Zod;
    `normalizarFichaExtendida`), `experiencias`, `tramos_2027` (tramos activos de
    `temporada_tramos` temporada 2027 con sus franjas de
    `temporada_tramos_franjas`), `tarifas` (con `id` y `precio_final`),
    `incluidos_gratis` (alias `incluidos_gratuitos`, de `barco_incluidos ->
    extras`), `extras_pago` (extras activos de pago de la empresa) y
    `disponibilidad` (`desde`, `hasta`, `ocupados`, `tbc` vigentes e `ical_url`).
    Query params `desde`/`hasta` (AAAA-MM-DD, por defecto hoy..+30 días, máx.
    366) validados con 400; `obtenerOcupaciones` acepta rango opcional. Nunca
    expone `seguro_privado` ni datos de clientes.
  - `POST /api/canales/reservas` / `utils/canales-sincronizacion.ts`: el esquema
    acepta `pasajeros`, `experiencia` y `extras_ids` (UUID, máx. 20) junto a
    `moneda`. `calcularPrecioCanal` recalcula el total oficial antes de crear o
    reutilizar el TBC y la propuesta: tarifa aplicable con `findApplicableRate`
    (duración de la franja × temporada) + `calculateFinalPrice` + extras de pago
    activos de la empresa; sin tarifa se mantiene `importe` como respaldo. El
    total se guarda en `reservas_externas.importe` y la propuesta lleva
    `base_price` + `extras_price` = `total_price`; la respuesta añade `moneda`,
    `importe`, `importe_base`, `importe_extras`, `fuente_precio`, `pasajeros`,
    `experiencia` y `extras_ids`. `pasajeros`/`experiencia`/`extras_ids` quedan
    en `datos_origen`.
  - Textos: guía de `/dashboard/canales` y pasos `guia-webhook` y
    `guia-conexion` de `utils/tutoriales-seccion.ts` actualizados (ES/EN).
    Gate: `TSC_EXIT=0`, `ESLINT_EXIT=0`, `BUILD_EXIT=0`, `GATE_BUILD_OK`
    (2026-12-23).
- **Bloque 0055 — Permiso de armador en alta manual/importación y franjas
  oficiales del tramo 2027 — 2026-12-23** (vigente, sin migración):
  - `app/actions/reservas-historicas.ts`: el gate de escritura pasa a ser
    administrador de plataforma o cualquier **miembro activo** (`membresias`)
    de la empresa armadora dueña del barco, que debe ser la empresa activa de
    la sesión (`barcos.empresa_id === contexto.empresaActivaId`); helpers
    `esMiembroActivoDe` y `puedeEscribirEnBarco`. El INSERT en `reservas` (alta
    manual e importación histórica), la comprobación de choques y la lectura de
    idempotencia del importador van con `createAdminClient()` (service role)
    tras validar el permiso: desaparece el `42501` («No tienes permiso para
    escribir reservas en esa flota.») que devolvía el alta con el JWT del
    usuario. `app/api/reservas/extraer-pdf/route.ts` aplica el mismo criterio
    ampliado en `puedeImportar`.
  - `app/actions/franjas.ts` · `consultarFranjasDisponibles({ barcoId, fecha })`:
    si la fecha cae dentro de un tramo activo de `temporada_tramos` /
    `temporada_tramos_franjas`, devuelve las franjas oficiales del tramo (con
    preferencia sobre las franjas propias del barco y el catálogo general de 6
    franjas); sin tramo vigente mantiene propias + catálogo. Alinea alta
    manual, propuestas y calendario en las mismas claves.
  - `app/dashboard/reservations/AltaReservaManual.tsx`: recarga las franjas al
    cambiar barco o fecha (limpiando la selección), las ordena por hora y avisa
    cuando son las del tramo oficial; textos del modal y de
    `utils/tutoriales-seccion.ts` (`abrir-importador`, `abrir-alta-manual`,
    `alta-manual`) actualizados ES/EN.
  - Gate: `TSC_EXIT=0`, `ESLINT_EXIT=0`, `BUILD_EXIT=0`, `GATE_BUILD_OK`
    (2026-12-23).
- **Bloque 0053 — Multimoneda EUR/USD/GBP, checkout del TBC de canal, QR
  inmediato en alta manual y finanzas por año — 2026-12-22** (vigente):
  - `0053_multimoneda_qr_manual_analiticas.sql`: `propuestas.moneda` y
    `reservas.moneda` (CHECK EUR/USD/GBP, default `'EUR'`),
    `reservas.capitan_nombre`, `propuestas.reserva_externa_id` (FK a
    `reservas_externas` + índice único parcial `uq_propuestas_reserva_externa`),
    `reserva_contratos.firmado_externamente` y CHECK de `firma_datos` ampliado
    con el marcador `'firmado_externamente'`; índices por moneda y
    `idx_reservas_es_historica_fecha`. `scripts/schema-snapshot.txt` y
    `utils/database.types.ts` regenerados (`node scripts/generate-db-types.mjs`).
  - **TBC de canal con checkout**: `POST /api/canales/reservas` acepta
    `cliente_telefono` y valida `moneda` (EUR/USD/GBP, transformada a
    mayúsculas). Si el `tbc` trae `clave_franja` (o una sola franja) e
    `importe > 0`, `utils/canales-sincronizacion.ts` crea o reutiliza la
    propuesta enlazada (`prepararCheckoutTbc` + `resolverClienteCanal`) y la
    respuesta incluye `checkout_url` (`urlPortalCliente`) y `propuesta_id`.
  - **Alta manual 2027**: `crearReservaManual` acepta `moneda`,
    `capitanNombre` y `contratoFirmadoExternamente` (default `true`); con la
    casilla marcada inserta el snapshot de `reserva_contratos` con firma externa
    (`crearContratoExterno`) para que el QR de embarque esté disponible al
    instante (rollback completo si falla). `AltaReservaManual.tsx` suma moneda,
    capitán y la casilla «Contrato ya firmado externamente».
  - **Multimoneda**: `propuestaSchema`/`crearPropuesta` aceptan `moneda`;
    `app/dashboard/proposals/page.tsx` suma selector EUR/USD/GBP (i18n
    `propuestas.moneda`); `/api/stripe/cobrar` lee `propuestas.moneda`, crea el
    PaymentIntent con `moneda.toLowerCase()` y copia la moneda a la reserva
    confirmada; el portal `/client/[id]` (`formatearMoneda`, `PortalPropuesta.moneda`
    y `PagoUnico`) muestra los importes en la moneda de la propuesta y no pinta
    como imagen la firma externa.
  - **Finanzas**: `/dashboard/finanzas` suma selector de año (Todos 2023–2027,
    2023–2027, Personalizado) y casilla «Incluir históricas» que suma
    `reservas.total_price` de `es_historica = true` por fecha de servicio a
    ingresos y rentabilidad por barco.
  - Tutoriales actualizados: `nueva-propuesta`, `alta-manual`, `filtros-finanzas`
    y `guia-webhook` (ES/EN). Gate: `TSC_EXIT=0`, `ESLINT_EXIT=0`,
    `BUILD_EXIT=0`, `GATE_BUILD_OK` (2026-12-22).
- **Bloque 0050 — Visibilidad global de flota del armador (migración `0049`) —
  2026-12-17**: helpers `private.cliente_visible_flota(uuid)` y
  `private.empresa_colaboradora_flota(uuid)` + políticas SELECT aditivas
  (`clientes_armador_flota_select`, `empresas_colaboradora_flota_select`); el
  armador pasa de 0 a 9 clientes visibles en datos reales. `/dashboard/clients`
  sale de `RUTAS_SOLO_AGENCIA`; `utils/sesion.ts` (`esModoFlotaGlobal`,
  `AccesoVisibilidadFlota`) y `obtenerAccesoVisibilidadFlota()` en
  `app/actions/sesion.ts`; `utils/origen-flota.ts` + `OrigenFlotaBadge.tsx`;
  menú del armador con Clientes, Propuestas y Reservas; i18n `origen.*`,
  `flota.*`; pasos `filtro-propuestas-flota`, `origen-propuesta`,
  `origen-cliente`, `aviso-flota-solo-lectura`, `origen-reserva`.
- **Bloque 0050 — TBC por API de canales (migración `0050`) — 2026-12-17**:
  `reservas_externas.expira_el timestamptz`, CHECK de `estado` ampliado a
  `confirmada | cancelada | tbc`, índice parcial `idx_reservas_externas_tbc_expira`,
  función `liberar_tbc_externas_expiradas()` y job `pg_cron`
  `liberar-tbc-externas-cada-minuto`. `POST /api/canales/reservas` acepta `tbc`
  y `expira_el` (sin él suma `config_armador.minutos_tbc`, 4320 = 72 h por
  defecto); `buscarChoqueDeFranjas` evita pisar reservas vivas o TBC de agencia
  (409); iCal e importación manual limpian `expira_el`. El calendario y
  `/dashboard/canales` rotulan `<plataforma> · TBC`; tutoriales `guia-webhook` y
  `reservas-externas` actualizados.
- **Canales para agencia VIP + widget «Toda la flota» bilingüe — 2026-12-17**:
  `esAgenciaVip()` y `puedeVerCanales()` ampliados (admin, armador, agencia VIP);
  la agencia VIP solo crea/revoca API keys propias; `/dashboard/canales` oculta
  URLs iCal, reservas externas, importación `.ics` y guías; el widget
  `/embed/disponibilidad` suma `flota=1`, `lang=es|en` y modo white-label con
  barcos de acuerdo firmado por ambas partes; tutoriales `cabecera-seccion`,
  `crear-api-key` y `embed-disponibilidad` actualizados.
- **Bloque 0051/0052 — Importador de reservas históricas 2023-2026 y alta
  manual 2027 — 2026-12-17** (vigente):
  - `0051_reservas_historicas_y_manual_2027.sql`: `reservas.es_historica`,
    `origen_registro`, `archivo_origen_hash`, `notas_migracion`; índices
    `idx_reservas_es_historica` y parcial por hash; tipos regenerados.
  - `0052_reservas_historicas_sin_efectos.sql`: guard `NEW.es_historica = true`
    en `fn_movimiento_historial()` y `fn_sync_checklist_reserva()`.
  - Código: `utils/importador-reservas.ts`, `utils/pdf-texto.ts`,
    `app/api/reservas/extraer-pdf/route.ts`, `app/actions/reservas-historicas.ts`
    (`importarReservasHistoricas`, `crearReservaManual`).
  - UI en `/dashboard/reservations`: `ImportadorReservasHistoricas.tsx`
    (3 pasos: subir/pegar → revisar → importar; anclas
    `abrir-importador`, `importador-historico`, `importador-cargador`,
    `importador-revisor`) y `AltaReservaManual.tsx` (`abrir-alta-manual`,
    `alta-manual`), pastilla ámbar «Histórica»; solo visibles con
    `accesoFlota.modoFlota`.
  - Lectores vivos con `.eq('es_historica', false)`: KPI de flota, informes,
    4 consultas de `/api/cron/arm-emails` y guard en `app/actions/cancelaciones.ts`.
  - i18n: `reservas.importar-historico`, `reservas.nueva-reserva`,
    `reservas.historica`, `reservas.historica-ayuda`.
- **Compactación de `CONTEXT.md` + gate estándar — 2026-12-17**: entradas
  `0001`–`0049` archivadas en
  `docs/archivo/CONTEXT-HISTORICO-0001-0049.md`; nuevo `scripts/_gate-build.cmd`;
  `.clinerules` con prohibición de lecturas completas de archivos pesados y gate
  estandarizado. Gate: `TSC_EXIT=0`, `ESLINT_EXIT=0`, `BUILD_EXIT=0`,
  `GATE_BUILD_OK`.

## 7. Pendientes abiertos

- **0065 en vivo (contrato por barco)**: firmar un contrato de prueba desde
  `/client/[id]` con un barco con texto propio (p. ej. Saxdor 400 GTO o
  Bitpi · Quicksilver 755) y con otro sin texto propio (p. ej. Aquila 36 Sport)
  para verificar que el primero usa `barcos.contrato_texto` y el segundo la
  plantilla del armador, y que el snapshot firmado y el QR los muestran con
  párrafos correctos. Aplicar `supabase/migrations/0060_barco_contrato_texto.sql`
  en cualquier otro entorno Supabase. Pendiente funcional: decidir si las
  matrículas de los barcos deben vivir en una columna propia de `barcos`
  (hoy solo están dentro del texto del contrato) y si algunos barcos de la
  empresa `Marc` duplican a los de THE TRIBE (Bitpi, FIM, Scan F35, Sole,
  Thunder, Saxdor Blue).
- **0066 — Altas de usuario que siguen pendientes** (bloque 0066): falta correo
  para Victor Riera Ribas (+34615807721), Michelle (OPERATIONS) y el segundo
  contacto de Liam en The Ibiza Social Club (Isobel Ayling y Liam McDonald
  comparten `theibizasocialclub@gmail.com`; hoy hay una sola cuenta «The Ibiza
  Social Club»). Los 4 acuerdos nuevos de agencia están **sin firmar**: armador y
  agencia deben firmarlos desde `/dashboard/acuerdos`. Decidir si las agencias
  nuevas pasan a `nivel_agente = 'vip'` (hoy `simple`) y si su acuerdo permite
  cobrar depósito (`puede_cobrar_deposito = false`). Las contraseñas temporales
  se entregan fuera del repo y la app no tiene recuperación por email: cada
  usuario debe cambiarla en `/dashboard/config`.
- **0064 en vivo (años y archivo histórico)**: como armador de THE TRIBE,
  comprobar que `/dashboard/reservations` abre en `Operativas` con el año en
  curso, que el desplegable de año lista 2023–2027 (y sumará 2028 solo), que
  `Archivo histórico` → `Todos` cuenta 1.610 reservas y que los filtros
  2026/2025/2024/2023, la búsqueda libre y la ficha del PDF muestran agente,
  ocasión, IVA/combustible, bebidas, extras y depósito/saldo; y que
  `/dashboard/finanzas` en 2023-2025 oculta las tarjetas a 0,00 € con el
  subtítulo «Archivo histórico…» mientras 2026/2027 las mantienen. Si existe
  otro entorno Supabase, aplicar `supabase/migrations/0059_anios_reservas.sql`.
- **0063 en vivo (flota histórica importada)**: entrar como armador de THE TRIBE
  y comprobar que los 69 barcos históricos ya **no** aparecen en
  `/dashboard/boats`, `/dashboard/calendar`, el alta manual de reserva,
  `/dashboard/proposals` (y la presentación de flota), `/dashboard/acuerdos`,
  `/dashboard/canales` ni el selector de barco de `/dashboard/finanzas`; que en
  `/dashboard/finanzas` (con «Incluir históricas») siguen viéndose las reservas
  antiguas (1.610) y que `/dashboard/rates` continúa mostrando solo los 14
  barcos activos. Si existe otro entorno Supabase, aplicarle
  `supabase/migrations/0057_punto_embarque_barco.sql` y
  `supabase/migrations/0058_barcos_es_historico.sql`.
- **0061 en vivo (flota oficial 2027 de THE TRIBE)**: entrar como armador de
  THE TRIBE y revisar `/dashboard/boats` (14 barcos activos, 5 incluidos cada
  uno) y `/dashboard/rates` (112 tarifas: Alta/Baja × Early/Half/Morning
  Full/Full); crear una propuesta en `Baja` y otra en `Alta` y comprobar que el
  precio final aplica el 10 % en las salidas *Early Riser* y *Morning Full
  Day*. Queda por completar por barco `imagenes`, datos técnicos (`eslora`,
  `manga`, `calado`, `motor`, `potencia`, `velocidad_crucero`, `camarotes`) y
  `ficha_pdf_url`, y decidir si los 5 incluidos globales conviven con los
  extras de pago existentes.
- **0060 en vivo (temporadas Alta/Baja y tarifas inline)**: entrar como
  `marc.armador@boatingibiza.test` (o admin) y abrir `/dashboard/rates`:
  deben verse **solo** las tarjetas Alta y Baja; desplegar un barco, cambiar
  precio base/descuento/precio final (los tres se recalculan), guardar y
  recargar para confirmar persistencia; comprobar que un puesto sin permiso
  financiero (p. ej. `comercial`) recibe el aviso de puesto en lugar de
  guardar. Revisar también que una propuesta nueva con fecha de invierno
  cotiza con la tarifa de Baja y una de verano con la de Alta. Si existe otro
  entorno Supabase, aplicarle `supabase/migrations/0056_temporadas_alta_baja.sql`.
- **0058/0059 en vivo (React #441)**: tras desplegar, abrir `/dashboard/finanzas`
  en producción como `marc.armador@boatingibiza.test` y confirmar que ya no
  aparece `Minified React error #441` (Bloque 0059: constantes fuera de
  `'use server'`) y que el desplegable de **Categoría** y **Tipo** de pago se
  pinta con sus opciones; probar además una mutación de finanzas (marcar pagado
  un pago de empleado o crear un gasto) y un cambio de empresa activa desde el
  menú.
- **0057 en vivo (finanzas + pagos)**: entrar como `marc.armador@boatingibiza.test`
  y abrir `/dashboard/finanzas`: debe cargar sin quedarse en «Cargando…», con
  selector de año, «Incluir históricas», ingresos/gastos y aviso + «Reintentar»
  si se fuerza un error. Además, **volver a probar un cobro** (depósito o saldo
  desde la reserva) y añadir un extra: con la `0055` aplicada ya no deben
  aparecer los `42703 record "new" has no field "es_historica"` (antes fallaban
  `pagos`, `comisiones`, `comision_abonos` y `lineas_reserva`). Si existe otro
  entorno Supabase (staging/producción), aplicarle también
  `supabase/migrations/0055_fix_guards_es_historica_multitabla.sql`.
- **0056 en vivo (alta manual Marc)**: entrar como `marc.armador@boatingibiza.test`
  (puesto `coordinador` + membresía armadora) y guardar un alta manual con fecha
  dentro de un tramo 2027 y una importación histórica; confirmar que el
  desplegable ofrece las franjas oficiales del tramo y que ya no aparece «No
  tienes permiso para escribir reservas en esa flota.» (la migración `0054` ya
  está aplicada en el proyecto `the-tribe`).
- **0054 en vivo**: probar `GET /api/canales/flota?desde=…&hasta=…` con API key
  real (ficha extendida, experiencias, tramos 2027, incluidos, extras de pago y
  disponibilidad) y `POST /api/canales/reservas` con `pasajeros`, `experiencia`
  y `extras_ids` → total recalculado desde tarifas + extras y `checkout_url` con
  el importe oficial.
- **0053 en vivo**: aplicar `0053_multimoneda_qr_manual_analiticas.sql` en
  Supabase y probar: webhook `tbc` con `clave_franja` + `importe` → respuesta con
  `checkout_url` → pago en `/client/[id]` con moneda USD/GBP; alta manual 2027
  con «Contrato ya firmado externamente» → QR visible al instante; selector de
  año y «Incluir históricas» en `/dashboard/finanzas` con datos reales.
- **Entorno**: faltan `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`,
  `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`,
  `CRON_SECRET` y `NEXT_PUBLIC_SITE_URL` en `.env.local`/Vercel; definir también
  `APP_ENCRYPTION_KEY` propia (hoy cae a la service role).
- **E2E del criterio §13**: propuesta → TBC → aceptar → pago con
  `4242 4242 4242 4242` → reserva confirmada + QR; 3DS con
  `4000 0027 6000 3184`; webhook en *Live Mode*.
- **Pruebas operativas**: reembolsos de test (armador con
  `refund_application_fee` y agencia por política), emails ARM (idempotencia
  `omitidos`), vista capitán en móvil real y aviso al coordinador por email.
- **Canales/VIP reales**: entrar como Joel VIP (acuerdo firmado → widget «Toda
  la flota») e IMA Club (acuerdo con Marc sin firmar → widget vacío) y revisar
  `/embed/disponibilidad?agencia=<id>&flota=1&lang=en`.
- **Seguridad**: activar *Leaked Password Protection* en Supabase Auth; CSP con
  `nonce` + `strict-dynamic` en `proxy.ts`; rate limiting en almacén compartido
  (Redis/Upstash).
- **Permisos finos §3.3** (plantilla por puesto + `permisos` jsonb) en las
  políticas de `private`.
- **Contratos**: sustituir `config_armador.plantilla_contrato` provisional
  (`0038`) por el texto legal definitivo; decidir sobre la pestaña legacy
  `contratos` frente a `reserva_contratos`.
- **Limpieza**: retirar `conversaciones`/`mensajes` y `enviarMensajeCliente`
  (chat interno ya reemplazado por WhatsApp); unificar columnas heredadas en
  inglés (`pagos.*`, `propuestas.*`, `reservas.*`, `tarifas.*`, `extras.*`,
  `comisiones.*`, `pasajeros.*`, `leads.*`); decidir si `temporadas` y
  `publicaciones_marketing` se documentan en v3; política RLS de `extras` por
  `empresa_proveedora_id`.
- **Negocio**: `config_plataforma.quien_asume_stripe` aún no se aplica;
  reembolsos automáticos y reintento asíncrono de cargos fallidos; detalle por
  proveedor en extras de la propuesta; token efímero por cliente en el portal.

## 8. Decisiones clave (resumen)

- RLS con helpers `private` `SECURITY DEFINER` (`search_path = ''`) y RPC de
  disponibilidad en `public` (PostgREST) también `SECURITY DEFINER`.
- `reservas`/`propuestas` guardan `clave_franja text`; el solape se resuelve por
  horas de `franjas_horarias`. TBC serializado con `pg_advisory_xact_lock`.
- Aceptación **solo tras el cobro**: `confirmar_pago_propuesta` idempotente con
  `FOR UPDATE`; `aceptar_propuesta` se retiró en `0020`.
- Stripe: `direct charges` + `application_fee_amount`; línea de plataforma con
  `empresa_cobradora_id = NULL`; SetupIntent en plataforma y clonado por cuenta;
  `allowed_payment_method_types` y `automatic_payment_methods` son excluyentes.
- `propuestas.base_price` = precio del barco; `total_price` = barco + margen de
  agencia; `reservas.total_price` = pago inicial (líneas) + saldo.
- Teléfonos internacionales `+<prefijo><dígitos>` (`utils/telefonos.ts`).
- Tipos generados desde `scripts/schema-snapshot.txt` (sin CLI de Supabase).
- Tramos de temporada (`temporada_tramos` / `temporada_tramos_franjas`) mandan
  sobre las franjas generales cuando están activos; 5 tramos de 2027 cargados.
- El esquema `public` no tiene fila de «empresa plataforma»: la tasa va como
  línea con `empresa_cobradora_id = NULL` y sale de `config_plataforma`.

## 9. Cómo trabajar conmigo (IA)

- Si una petición contradice v3, avisar antes de implementar.
- Si un importe/porcentaje va a quedar fijo en código, parar y proponer leerlo
  de la tabla de configuración.
- Antes de crear una tabla, consultar el esquema real (MCP de Supabase).
- Antes de tocar `disponibilidad` o `pagos`, revisar §5.3, §6 y §8 de v3.
- Al cerrar cada bloque: actualizar este archivo (§6 y §7), sincronizar
  tutoriales, pasar el gate y publicar con commit + push.

---

Histórico completo (`0001`–`0049`): [`docs/archivo/CONTEXT-HISTORICO-0001-0049.md`](docs/archivo/CONTEXT-HISTORICO-0001-0049.md)
