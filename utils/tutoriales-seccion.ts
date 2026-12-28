/**
 * Guías detalladas por pantalla del dashboard (Fase 14).
 *
 * Cada ruta de `/dashboard/*` tiene su propio recorrido bilingüe (ES/EN): el
 * modal `TutorialSeccionModal` replica la mecánica estricta del tour global
 * `TutorialModal` (spotlight `z-[9999]`, cuatro paneles que bloquean los clics
 * fuera del elemento enfocado, tarjeta con Anterior / Siguiente / Finalizar y
 * «Saltar tutorial», y tarjeta centrada si el elemento no está visible).
 *
 * REGLA PERMANENTE (`.clinerules` n.º 6 y `CONTEXT.md` §7/§8): cada vez que se
 * cree, modifique o elimine un segmento, botón o flujo funcional en cualquier
 * pestaña de `/dashboard/*`, hay que crear o actualizar aquí sus pasos (ES y
 * EN) y sus anclajes `data-seccion-tour="..."` antes de cerrar el bloque.
 *
 * El botón «Tutorial de esta sección» vive en `PageHeaderNautico` y
 * `HeroNautico`: detecta la ruta con `usePathname()` y dispara el evento
 * `EVENTO_ABRIR_TUTORIAL_SECCION`, que escucha el modal único montado en
 * `DashboardShell`.
 */

export type PasoSeccion = {
  /** Valor de `data-seccion-tour` del bloque a enfocar (respaldo: `data-tour`). */
  objetivo: string;
  /**
   * Botón/pestaña/toggle que abre la vista del objetivo cuando está oculta:
   * selector CSS (p. ej. `[data-tour-tab="admin-parametros"]`) o secuencia de
   * selectores a pulsar en orden. Si el objetivo ya es visible, el modal no
   * lo busca siquiera.
   */
  prepararSelector?: string | string[];
  titulo: { es: string; en: string };
  descripcion: { es: string; en: string };
};

const paso = (
  objetivo: string,
  tituloEs: string,
  tituloEn: string,
  descripcionEs: string,
  descripcionEn: string,
  prepararSelector?: string | string[],
): PasoSeccion => ({
  objetivo,
  ...(prepararSelector ? { prepararSelector } : {}),
  titulo: { es: tituloEs, en: tituloEn },
  descripcion: { es: descripcionEs, en: descripcionEn },
});

/** Evento DOM que abre el tutorial de la sección actual (lo escucha el modal). */
export const EVENTO_ABRIR_TUTORIAL_SECCION = "boating:abrir-tutorial-seccion";

/** Pide abrir el tutorial de la ruta actual desde cualquier botón disparador. */
export function solicitarTutorialSeccion(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(EVENTO_ABRIR_TUTORIAL_SECCION));
}

export const GUIAS_SECCION: Record<string, PasoSeccion[]> = {
  "/dashboard": [
    paso(
      "hero-inicio",
      "Tu pulso de hoy",
      "Today at a glance",
      "El hero muestra la empresa activa y tu puesto. Es tu estado de conexión: todo el panel (menú, KPI y permisos) trabaja sobre esta empresa; si cambias de empresa en el lateral, esta vista se recalcula.",
      "The hero shows the active company and your role. This is your connection state: the whole panel (menu, KPIs and permissions) works on this company; switch company in the sidebar and this view recalculates.",
    ),
    paso(
      "accesos-inicio",
      "Accesos rápidos",
      "Quick access",
      "Atajos a tus pantallas clave según tu tipo de empresa (flota, tarifas, operación, propuestas, leads…). La pastilla dorada es la acción principal recomendada para hoy.",
      "Shortcuts to your key screens based on your company type (fleet, rates, operation, proposals, leads…). The gold pill is today's recommended main action.",
    ),
    paso(
      "inicio-crm",
      "CRM: leads y clientes (0047)",
      "CRM: leads & clients (0047)",
      "Tarjeta destacada para agencias y administradores: cuenta los leads en seguimiento y las fichas de clientes de la empresa activa, y lleva en un clic a «Leads (CRM)» o a «Clientes». Es el punto de partida comercial del panel.",
      "Highlighted card for agencies and administrators: counts the leads being followed up and the client records of the active company, and jumps in one click to «Leads (CRM)» or «Clients». It is the commercial starting point of the panel.",
    ),
    paso(
      "kpis-inicio",
      "Indicadores (KPI)",
      "Key indicators (KPIs)",
      "Los KPI se calculan en el servidor para la empresa activa: el armador ve barcos activos, salidas de hoy y comisiones a liquidar; la agencia, leads activos, franjas en TBC, reservas confirmadas y comisiones por cobrar.",
      "KPIs are computed on the server for the active company: owners see active boats, today's departures and commissions to settle; agencies see active leads, TBC slots, confirmed reservations and commissions to collect.",
    ),
    paso(
      "salidas-inicio",
      "Próximas salidas",
      "Upcoming departures",
      "La tabla resume las próximas salidas visibles para tu empresa (fecha, franja, barco, titular si tu rol puede verlo y estado). «Ver todas» lleva a Reservas.",
      "The table lists the next departures visible to your company (date, time slot, boat, holder if your role may see it, and status). «View all» opens Reservations.",
    ),
    paso(
      "checklist-inicio",
      "Preparación · día anterior (0036)",
      "Preparation · day-before checklist (0036)",
      "La columna «Preparación» de cada próxima salida muestra la checklist del día anterior: los extras gratuitos incluidos de serie en el barco y los extras de la reserva. La tripulación asignada marca cada ítem con su nombre y la hora; si no hay nada que preparar, la columna queda vacía.",
      "The «Preparation» column on each upcoming departure shows the day-before checklist: the free extras included as standard on the boat plus the booking's extras. Assigned crew tick each item with their name and time; when there is nothing to prepare, the column stays empty.",
    ),
    paso(
      "notificaciones",
      "Avisos en tiempo real",
      "Real-time alerts",
      "La campana recibe TBC, pagos, incidencias y nuevos leads al momento. El badge cuenta los avisos sin leer; puedes marcarlos todos como leídos desde el desplegable.",
      "The bell receives TBC, payments, incidents and new leads instantly. The badge counts unread alerts; you can mark them all as read from the dropdown.",
    ),
  ],
  "/dashboard/boats": [
    paso(
      "cabecera-seccion",
      "Flota de barcos",
      "Boat fleet",
      "Aquí vives tu flota. El botón «Tutorial de esta sección» de la cabecera reabre esta guía cuando la necesites; el resto de la pantalla queda bloqueado mientras dura el recorrido.",
      "This is your fleet home. The «Section guide» button in the header reopens this guide whenever you need it; the rest of the screen stays locked while the tour runs.",
    ),
    paso(
      "nuevo-barco",
      "Alta de embarcación",
      "Add a boat",
      "«Añadir Nuevo Barco» abre la ficha: nombre, capacidad, precio base, modalidad de tarifa y estado activo. Sin capacidad o precio válidos, la propuesta no podrá cotizar este barco.",
      "«Add New Boat» opens the boat form: name, capacity, base price, rate plan and active flag. Without a valid capacity or price, proposals cannot quote this boat.",
    ),
    paso(
      "modalidad-tarifa",
      "Modalidad: todo incluido vs solo barco",
      "Rate plan: all-inclusive vs boat only",
      "La modalidad se muestra al cliente en su propuesta: verde «todo incluido» (barco, capitán, combustible e IVA) o ámbar «solo barco» (combustible, capitán si aplica e IVA al 21 % aparte). «Pendiente de confirmar» no muestra aviso.",
      "The rate plan is shown to the client on their proposal: green «all-inclusive» (boat, captain, fuel & VAT) or amber «boat only» (fuel, captain if applicable & 21% VAT paid separately). «To be confirmed» shows no notice.",
    ),
    paso(
      "incluidos-barco",
      "Incluidos de serie por barco (0036)",
      "Standard inclusions per boat (0036)",
      "En el modal de alta/edición marcas qué extras gratuitos van siempre a bordo (0 €, «Incluido · 0 €»): salen en la propuesta del cliente y en la checklist de preparación del día anterior. Solo aparecen los extras gratuitos y activos de tu catálogo; créalos antes en «Mis extras» marcando «Es gratuito».",
      "In the add/edit modal you tick which free extras are always on board (0 €, «Included · 0 €»): they appear on the client proposal and on the day-before preparation checklist. Only free, active catalogue extras show up; create them first in «My extras» flagged as free.",
      '[data-seccion-tour="nuevo-barco"]',
    ),
    paso(
      "ficha-tecnica",
      "Ficha técnica extendida (0048)",
      "Extended technical fact sheet (0048)",
      "Despliega «Ficha técnica» en la ficha del barco para completar eslora, manga, calado, año, motor, velocidad de crucero, combustible, capacidad de personas y tripulación. Es información que se muestra al cliente en el detalle del calendario y en la ficha VIP; los campos vacíos simplemente no se muestran.",
      "Expand «Technical fact sheet» in the boat form to fill in length, beam, draft, year, engine, cruising speed, fuel, passenger capacity and crew. This information is shown to the client in the calendar detail and on the VIP fact sheet; empty fields are simply hidden.",
      '[data-seccion-tour="nuevo-barco"]',
    ),
    paso(
      "seguro-privado",
      "Seguro privado del barco (0048)",
      "Private boat insurance (0048)",
      "Despliega «Seguro privado» para guardar aseguradora, número de póliza, fecha de vencimiento y coberturas. Es un dato interno de la empresa para controlar la vigencia del seguro; nunca se publica en la web ni en las propuestas del cliente.",
      "Expand «Private insurance» to store insurer, policy number, expiry date and coverages. It is internal company data to keep track of insurance validity; it is never published on the website or on client proposals.",
      '[data-seccion-tour="nuevo-barco"]',
    ),
    paso(
      "punto-embarque",
      "Punto de embarque con mapa (0057)",
      "Boarding point with map (0057)",
      "Abre la ficha del barco (botón de la ficha técnica) y despliega «Punto de embarque»: dirección, latitud y longitud opcionales y el enlace de Google Maps. Con eso el cliente ve en su pase QR la dirección, un mapa y el botón «Abrir en Google Maps». El mapa se previsualiza mientras escribes; las coordenadas mandan sobre la dirección.",
      "Open the boat record (fact sheet button) and expand «Boarding point»: address, optional latitude & longitude and the Google Maps link. With that the client sees the address, a map and the «Open in Google Maps» button on their QR pass. The map previews live while you type; coordinates take precedence over the address.",
      '[data-seccion-tour="abrir-ficha-barco"]',
    ),
    paso(
      "tabla-flota",
      "Tu flota de un vistazo",
      "Your fleet at a glance",
      "La tabla lista cada barco con portada, foto(s), experiencia(s), ficha PDF, capacidad, precio base y estado. El lápiz edita la ficha; la papelera elimina el barco. No aparecen los barcos históricos dados de alta al importar las reservas en PDF (2023-2026): solo existen para sostener esas reservas antiguas.",
      "The table lists every boat with cover photo, photo(s), experience(s), PDF fact sheet, capacity, base price and status. The pencil edits the record; the bin deletes the boat. Historical boats created when importing the PDF bookings (2023-2026) are not listed: they only exist to back those old bookings.",
    ),
    paso(
      "fotos-experiencias",
      "Galería, experiencias y ficha PDF",
      "Gallery, experiences & PDF fact sheet",
      "El botón de fotos abre el gestor multimedia: arrastra varias fotos a la vez (la primera es la portada), crea experiencias a bordo («Sunset en Formentera»…) y sube la ficha técnica PDF que la agencia ofrece al cliente. Las fotos se guardan solas; las experiencias, con «Guardar cambios».",
      "The photo button opens the media manager: drag several photos at once (the first is the cover), create onboard experiences («Sunset in Formentera»…) and upload the PDF fact sheet the agency offers the client. Photos save automatically; experiences, with «Save changes».",
    ),
  ],
  "/dashboard/acuerdos": [
    paso(
      "cabecera-seccion",
      "Acuerdos con agencias (0047)",
      "Agency agreements (0047)",
      "Aquí se cierran los acuerdos entre el armador y cada agencia: flota autorizada, comisión, base de cálculo y permiso para cobrar depósito. El acuerdo solo surte efecto cuando lo firman las dos partes; el botón de la cabecera reabre esta guía.",
      "This is where the owner and each agency seal their agreements: authorised fleet, commission, calculation base and permission to collect the deposit. An agreement only takes effect once both parties sign it; the header button reopens this guide.",
    ),
    paso(
      "nueva-agencia-colaboradora",
      "Alta de agencia colaboradora (0049)",
      "Create a partner agency (0049)",
      "Botón de la cabecera, visible solo para el armador y el admin de plataforma: abre el alta conjunta de agencia + acuerdo. Si ya existe una agencia con ese nombre, la reutiliza y solo crea el acuerdo.",
      "Header button, shown only to owners and platform admins: opens the joint agency + agreement form. If an agency with that name already exists it is reused and only the agreement is created.",
    ),
    paso(
      "form-nueva-agencia",
      "Formulario de alta",
      "Creation form",
      "Eliges nombre de la agencia, comisión, base comisionable, permiso de depósito, condiciones y la flota autorizada (toda la flota o barcos concretos de tu empresa). Opcionalmente indicas el responsable: con su email se le crea el acceso como coordinador de la agencia. El acuerdo nace en borrador pendiente de firma.",
      "You choose the agency name, commission, commissionable base, deposit permission, terms and the authorised fleet (whole fleet or specific boats of your company). Optionally you set the contact: with their email an account is created as coordinator of the agency. The agreement is born as a draft awaiting signature.",
    ),
    paso(
      "guardar-nueva-agencia",
      "Crear agencia y acuerdo",
      "Create agency and agreement",
      "El botón deja creados la agencia y su acuerdo en un solo paso (o solo el acuerdo si la agencia ya existía). Si no marcas «Autorizar toda mi flota» debes elegir al menos un barco; el botón queda bloqueado hasta entonces.",
      "The button creates the agency and its agreement in one step (or only the agreement if the agency already existed). If you do not tick «Authorise my whole fleet» you must pick at least one boat; the button stays disabled until then.",
      '[data-seccion-tour="form-nueva-agencia"]',
    ),
    paso(
      "lista-acuerdos",
      "Un acuerdo por cada pareja armador ↔ agencia (0048)",
      "One agreement per owner ↔ agency pair (0048)",
      "La lista se agrupa por la pareja formada por el armador y la agencia: hay una sola tarjeta por pareja, nunca duplicados. Si existían filas repetidas de la misma pareja, la pantalla muestra la que cubre la flota completa o, en su defecto, la de doble firma más reciente.",
      "The list is grouped by the owner–agency pair: there is a single card per pair, never duplicates. If repeated rows of the same pair existed, the screen shows the one covering the full fleet or, failing that, the most recent double-signed one.",
    ),
    paso(
      "tarjeta-acuerdo",
      "Tarjeta del acuerdo",
      "Agreement card",
      "Cada tarjeta resume el acuerdo entre tu empresa y la otra parte: de qué flota a qué agencia, si autoriza la flota completa o barcos concretos y el estado global. Solo ves los acuerdos en los que participa tu empresa activa.",
      "Each card summarises the agreement between your company and the other party: which fleet goes to which agency, whether it authorises the full fleet or specific boats, and the overall status. You only see agreements your active company takes part in.",
    ),
    paso(
      "vista-bilateral-acuerdo",
      "Vista bilateral armador | agencia (0049)",
      "Two-sided view owner | agency (0049)",
      "Cada acuerdo se lee de las dos partes a la vez: a la izquierda el armador y a la derecha la agencia, con el nombre real de cada empresa. El bloque de tu empresa activa se resalta en turquesa y lleva la marca «· Tú», así sabes siempre en qué lado estás firmando o leyendo.",
      "Each agreement is read from both sides at once: owner on the left, agency on the right, with the real name of each company. Your active company's block is highlighted in turquoise and carries the «· You» tag, so you always know which side you are reading or signing on.",
    ),
    paso(
      "firmas-acuerdo",
      "Doble firma obligatoria",
      "Two-way signature required",
      "Las tres pastillas muestran el estado de cada firma: armador, agencia y vigencia del acuerdo. Si cambias condiciones después de firmado, las firmas se reinician y hay que volver a firmar por ambas partes.",
      "The three pills show the status of each signature: owner, agency and whether the agreement is in force. If you change the terms after signing, the signatures reset and both parties must sign again.",
    ),
    paso(
      "condiciones-acuerdo",
      "Condiciones económicas",
      "Commercial terms",
      "Detalla la comisión pactada (%), sobre qué base se calcula, si la agencia puede cobrar el depósito al cliente y el texto libre de condiciones (plazos de pago, cancelación, normas de uso de la flota).",
      "It details the agreed commission (%), the base it is calculated on, whether the agency may charge the client the deposit, and the free-text terms (payment deadlines, cancellation, fleet use rules).",
    ),
    paso(
      "firma-agencia",
      "Firmar como agencia",
      "Sign as agency",
      "La agencia firma el acuerdo con un clic. Mientras no estén las dos firmas, la agencia no ve los barcos en su calendario y no puede usar el cobro de depósito del broker.",
      "The agency signs the agreement with one click. Until both signatures are in place, the agency does not see the boats in its calendar and cannot use the broker deposit form.",
    ),
    paso(
      "editar-acuerdo",
      "Editar condiciones (armador)",
      "Edit terms (owner)",
      "Solo el armador puede renegociar el acuerdo. Abre el formulario de edición; si ya estaba firmado, al guardar se reinician las firmas para que la agencia valide las nuevas condiciones.",
      "Only the owner can renegotiate the agreement. It opens the edit form; if it was already signed, saving resets the signatures so the agency can validate the new terms.",
    ),
    paso(
      "edicion-acuerdo",
      "Formulario de condiciones",
      "Terms form",
      "Ajusta la flota autorizada (flota completa o barcos concretos), la comisión (0 a 100 %), la base comisionable, el permiso de depósito y el texto de condiciones. «Guardar condiciones» no firma; «Guardar y firmar» guarda y firma como armador en un solo paso.",
      "Adjust the authorised fleet (full fleet or specific boats), the commission (0 to 100%), the commissionable base, the deposit permission and the terms text. «Save terms» does not sign; «Save and sign» saves and signs as the owner in one step.",
      '[data-seccion-tour="editar-acuerdo"]',
    ),
    paso(
      "firma-armador",
      "Firmar como armador",
      "Sign as owner",
      "«Guardar y firmar» deja la firma del armador estampada. El acuerdo queda pendiente solo de la firma de la agencia; cuando ella firme, el acuerdo pasa a vigente y se abren su calendario y su depósito de broker.",
      "«Save and sign» stamps the owner's signature. The agreement then only awaits the agency's signature; once they sign, it becomes valid and their calendar and broker deposit are unlocked.",
      '[data-seccion-tour="editar-acuerdo"]',
    ),
  ],
  "/dashboard/calendar": [
    paso(
      "cabecera-seccion",
      "Calendario de disponibilidad",
      "Availability calendar",
      "Aquí ves y bloqueas franjas por barco y día. El botón «Liberar TBC caducados» de la cabecera limpia las retenciones temporales de 15 minutos que ya expiraron y deja libres esas franjas.",
      "Here you view and block time slots per boat and day. The «Release expired TBC» button in the header clears 15-minute temporary holds that already expired and frees those slots.",
    ),
    paso(
      "tramo-horario-activo",
      "Tramo horario de temporada (0049)",
      "Season time block (0049)",
      "La pastilla dorada muestra el tramo de temporada que cubre el día activo (por ejemplo «Temporada alta · 16 may – 10 ago»). Mientras hay tramo vigente, las franjas de la rejilla son las suyas (media jornada y jornada completa) en lugar del catálogo general; si cambias a una fecha sin tramo, vuelven las franjas por defecto.",
      "The gold pill shows the season time block covering the active day (e.g. «High season · 16 May – 10 Aug»). While a block is in force, the grid slots are its own (half day and full day) instead of the general catalogue; if you move to a date with no block, the default slots come back.",
    ),
    paso(
      "selector-disponibilidad",
      "Periodo, buscador y fecha (0048)",
      "Period, search & date (0048)",
      "La barra superior reúne todo: flechas para mover el periodo (un mes en «Por barco», un día en «Por día»), «HOY», el buscador de flota, el selector de fecha y el conmutador de vista. Las franjas se recalculan solas al cambiar la fecha.",
      "The top bar gathers everything: arrows to move the period (one month in «By boat», one day in «By day»), «TODAY», the fleet search box, the date picker and the view switch. Slots recalculate by themselves when the date changes.",
    ),
    paso(
      "toggle-vista",
      "Dos vistas: Por barco y Por día (0048)",
      "Two views: By boat and By day (0048)",
      "«Por barco» muestra la flota en tarjetas con las franjas del día elegido y un mini-calendario del mes. «Por día» pinta una rejilla con la flota en filas y las franjas horarias en columnas para ver la ocupación de todos los barcos de un vistazo.",
      "«By boat» shows the fleet as cards with the chosen day's slots plus a month mini-calendar. «By day» paints a grid with the fleet as rows and time slots as columns so you can see every boat's occupancy at a glance.",
    ),
    paso(
      "mini-calendario",
      "Mini-calendario del mes",
      "Month mini-calendar",
      "Semana de lunes a domingo: el día activo va en turquesa, hoy lleva borde claro y el punto ámbar avisa de que ese día hay franjas ocupadas o reservas externas. Un clic cambia el día activo.",
      "Monday-to-Sunday week: the active day is turquoise, today has a light border and the amber dot warns that the day has busy slots or external bookings. One click changes the active day.",
      '[data-tour-tab="calendario-barco"]',
    ),
    paso(
      "tarjeta-barco-calendario",
      "Tarjetas de la flota",
      "Fleet cards",
      "Cada tarjeta es un barco del día activo con sus franjas: verde «Disponible» (clic para bloquear), gris «Bloqueado» (clic para liberar), violeta «TBC» y ámbar de canal externo. El botón «Ver detalles» abre el detalle rápido del barco.",
      "Each card is a boat for the active day with its slots: green «Available» (click to block), grey «Blocked» (click to release), violet «TBC» and amber for external channels. The «View details» button opens the boat's quick detail.",
      '[data-tour-tab="calendario-barco"]',
    ),
    paso(
      "vista-por-dia",
      "Vista Por día: rejilla flota × franjas (0048)",
      "By day view: fleet × slots grid (0048)",
      "La primera columna fija los barcos y las columnas siguientes son las franjas horarias del día. Cada celda se colorea igual que en las tarjetas: verde «Disponible» (con «+»), gris «Bloqueado», violeta «TBC», rosa «Reservado» y ámbar con la plataforma del canal externo. Un clic en una celda libre la bloquea; en una bloqueada, la libera.",
      "The first column pins the boats and the following columns are the day's time slots. Each cell is coloured like the cards: green «Available» (with «+»), grey «Blocked», violet «TBC», pink «Reserved» and amber with the external channel platform. One click on a free cell blocks it; on a blocked one, it releases it.",
      '[data-tour-tab="calendario-dia"]',
    ),
    paso(
      "fila-barco-dia",
      "Fila del barco",
      "Boat row",
      "Cada fila es un barco de la flota filtrada. El nombre abre el mismo detalle rápido que «Ver detalles» en la vista Por barco, así puedes consultar fotos, ficha y tarifas sin cambiar de vista.",
      "Each row is a boat from the filtered fleet. The name opens the same quick detail as «View details» in the By boat view, so you can check photos, fact sheet and rates without switching views.",
      '[data-tour-tab="calendario-dia"]',
    ),
    paso(
      "externas-dia",
      "Reservas de canales externos del día (0048)",
      "External channel bookings for the day (0048)",
      "Debajo de la rejilla se listan las reservas entrantes de Click&Boat, Viator, webhooks… que pisan el día activo, con su plataforma, resumen y rango de fechas. Su franja aparece en ámbar en la rejilla y no se libera a mano: se libera cuando la reserva se cancela en el canal.",
      "Below the grid the inbound bookings from Click&Boat, Viator, webhooks… overlapping the active day are listed, with platform, summary and date range. Their slot shows amber in the grid and is not released by hand: it frees itself when the booking is cancelled on the channel.",
      '[data-tour-tab="calendario-dia"]',
    ),
    paso(
      "leyenda-calendario",
      "Leyenda de estados (0048)",
      "Status legend (0048)",
      "La leyenda recuerda el código de colores de las franjas: verde Disponible, gris Bloqueado, violeta TBC, rosa Reservado y ámbar Canal externo. En modo consulta (agencias) avisa además de que las franjas son de solo lectura.",
      "The legend recalls the slot colour code: green Available, grey Blocked, violet TBC, pink Reserved and amber External channel. In read-only mode (agencies) it also warns that slots are view-only.",
    ),
    paso(
      "ver-detalles-barco",
      "Detalle rápido del barco (0048)",
      "Boat quick detail (0048)",
      "«Ver detalles» abre un modal con la información del barco sin salir del calendario: fotos, ficha técnica, incluidos y no incluidos, tarifas por duración y un acceso directo para crear una propuesta con la fecha activa.",
      "«View details» opens a modal with the boat's information without leaving the calendar: photos, technical fact sheet, inclusions and exclusions, rates per duration and a shortcut to create a proposal with the active date.",
      '[data-tour-tab="calendario-barco"]',
    ),
    paso(
      "modal-detalle-barco",
      "Modal de detalle del barco",
      "Boat detail modal",
      "El panel se cierra con la «X» o pulsando fuera. Dentro encontrarás las fotos del barco, la ficha técnica de solo lectura, lo que incluye y no incluye la tarifa, las tarifas por duración y la llamada a la acción para cotizar.",
      "The panel closes with the «X» or by clicking outside. Inside you will find the boat photos, the read-only technical fact sheet, what the rate includes and excludes, the rates per duration and the call to action to quote.",
      ['[data-tour-tab="calendario-barco"]', '[data-seccion-tour="ver-detalles-barco"]'],
    ),
    paso(
      "fotos-barco-detalle",
      "Fotos del barco",
      "Boat photos",
      "Hasta seis fotos del barco alineadas en miniatura: la primera es la portada. Sirven para reconocer la embarcación de un vistazo antes de cotizar.",
      "Up to six boat photos in thumbnails: the first one is the cover. They help you recognise the boat at a glance before quoting.",
      ['[data-tour-tab="calendario-barco"]', '[data-seccion-tour="ver-detalles-barco"]'],
    ),
    paso(
      "franja-canal-externo",
      "Bloqueo de canal externo (.ics o webhook)",
      "External channel block (.ics or webhook)",
      "Las franjas ámbar «Canal · Click&Boat» (o Viator, u otra plataforma) las crea la sincronización entrante de «Canales externos» al leer un calendario .ics o al recibir una reserva por webhook. No se liberan a mano desde aquí: se liberan solas cuando la reserva se cancela en el canal o cuando pausas/eliminas el calendario en «Canales externos».",
      "Amber «Channel · Click&Boat» slots (or Viator, or another platform) are created by the inbound sync in «External channels» when reading an .ics calendar or receiving a webhook booking. They cannot be released by hand from here: they free themselves when the booking is cancelled on the channel or when you pause/delete the calendar in «External channels».",
      '[data-tour-tab="calendario-barco"]',
    ),
    paso(
      "resumen-ficha-barco",
      "Ficha técnica y extras del barco",
      "Boat fact sheet & extras",
      "Bloque de solo lectura con la ficha técnica extendida (eslora, manga, calado, año, motor, velocidad, combustible, plazas y tripulación), las amenidades y las rutas o consumos de combustible. Debajo se listan «Incluye» y «No incluye» tal como se contarán al cliente.",
      "Read-only block with the extended fact sheet (length, beam, draft, year, engine, speed, fuel, passengers and crew), the amenities and the fuel routes or consumption. Below it «Includes» and «Does not include» are listed exactly as they will be told to the client.",
      ['[data-tour-tab="calendario-barco"]', '[data-seccion-tour="ver-detalles-barco"]'],
    ),
    paso(
      "tarifas-barco-detalle",
      "Tarifas por duración",
      "Rates per duration",
      "Cada fila resume una tarifa del barco: duración en horas, precio base, ruta o puerto y descuento aplicado. Son las mismas tarifas que usará la propuesta para cotizar.",
      "Each row summarises a boat rate: duration in hours, base price, route or port and applied discount. These are the same rates the proposal will use to quote.",
      ['[data-tour-tab="calendario-barco"]', '[data-seccion-tour="ver-detalles-barco"]'],
    ),
    paso(
      "cta-propuesta-barco",
      "Cotizar este barco",
      "Quote this boat",
      "El botón lleva a «Propuestas» llevando como contexto el barco y la fecha activa del calendario, para crear la propuesta sin volver a elegirlos.",
      "The button jumps to «Proposals» carrying the boat and the active calendar date as context, so you can create the proposal without picking them again.",
      ['[data-tour-tab="calendario-barco"]', '[data-seccion-tour="ver-detalles-barco"]'],
    ),
    paso(
      "calendario-consulta",
      "Modo consulta para agencias (0047)",
      "Read-only mode for agencies (0047)",
      "Si tu empresa es agencia, el calendario es de solo lectura: ves únicamente los barcos con un acuerdo firmado por ambas partes y sus franjas ocupadas, pero no puedes bloquear ni liberar. El aviso ámbar lo recuerda; para operar la disponibilidad, habla con el armador o firma el acuerdo en «Acuerdos con agencias».",
      "If your company is an agency, the calendar is read-only: you only see boats covered by an agreement signed by both parties and their busy slots, but you cannot block or release them. The amber notice reminds you; to manage availability, talk to the owner or sign the agreement in «Agency agreements».",
    ),
  ],
  "/dashboard/rates": [
    paso(
      "cabecera-seccion",
      "Temporadas y tarifas",
      "Seasons & rates",
      "Las tarifas alimentan cada propuesta: aquí ajustas las dos temporadas del año (Alta y Baja) y después los precios de cada barco, temporada, duración y puerto. Esta guía te lleva en ese orden.",
      "Rates power every proposal: here you set the two seasons of the year (High and Low) and then each boat's prices by season, duration and port. This guide walks you through that order.",
    ),
    paso(
      "temporadas",
      "Temporadas (Alta y Baja)",
      "Seasons (High and Low)",
      "Solo hay dos temporadas: Alta (1 de junio → 30 de septiembre) y Baja (1 de octubre → 31 de mayo). Pulsa una tarjeta para ajustar sus fechas: el cálculo compara día y mes, así que el rango se repite cada año sin volver a tocarlo.",
      "There are only two seasons: High (1 June → 30 September) and Low (1 October → 31 May). Click a card to adjust its dates: the calculation compares day and month, so the range repeats every year with no further changes.",
    ),
    paso(
      "tarifas-barco",
      "Tarifas agrupadas por barco",
      "Rates grouped by boat",
      "Cada barco tiene su propia tarjeta con el número de tarifas y una lista desplegable. Ábrela para ver sus filas (temporada, duración, ruta, precio base, descuento % y precio final), ordenadas de Baja a Alta. Las duraciones y puertos salen de tus franjas horarias de Configuración.",
      "Each boat now has its own card with the number of rates and a collapsible list. Open it to see its rows (season, duration, route, base price, discount % and final price), sorted from Low to High. Durations and ports come from your time slots in Settings.",
    ),
    paso(
      "editar-tarifa-inline",
      "Editar precios en la fila",
      "Edit prices inline",
      "Con el barco desplegado, edita precio base, descuento (%) o precio final en la propia fila: los tres campos se recalculan entre sí y «Guardar» solo se activa si hay cambios. El precio final es siempre precio base − descuento.",
      "With the boat expanded, edit base price, discount (%) or final price right in the row: the three fields recalculate each other and «Save» only enables when something changed. The final price is always base price − discount.",
      '[data-tour-abrir-barco="true"]',
    ),
    paso(
      "nueva-tarifa",
      "Nueva tarifa",
      "New rate",
      "«Nueva Tarifa» abre el alta: elige barco y temporada (Alta o Baja), ajusta duración y ruta, e indica precio base y descuento. Al guardar, la propuesta de ese barco ya cotiza con estos importes.",
      "«New Rate» opens the form: pick boat and season (High or Low), set duration and route, and enter base price and discount. Once saved, that boat's proposals quote with these amounts.",
    ),
  ],
  "/dashboard/proposals": [
    paso(
      "cabecera-seccion",
      "Propuestas comerciales",
      "Sales proposals",
      "Cada propuesta nace con un TBC que retiene la franja mientras el cliente decide. Desde aquí personalizas la presentación, creas la oferta y envías el portal de pago.",
      "Every proposal starts with a TBC that holds the time slot while the client decides. From here you personalise the presentation, create the offer and send the payment portal.",
    ),
    paso(
      "presentacion-flota",
      "Personalizar presentación de flota",
      "Customise fleet presentation",
      "«Personalizar presentación de flota» guarda tus fotos por barco y decide qué ve el cliente: tus fotos primero, opcionalmente las del armador, y la descarga de la ficha PDF. Los cambios se guardan solos.",
      "«Customise fleet presentation» saves your own photos per boat and decides what the client sees: your photos first, optionally the owner's, plus the PDF fact-sheet download. Changes save automatically.",
    ),
    paso(
      "nueva-propuesta",
      "Crear propuesta con TBC",
      "Create a proposal with TBC",
      "Al crearla eliges cliente, barco y fecha entre la flota libre de tus acuerdos, marcas la franja, el margen de agencia y la moneda (EUR, USD o GBP); el precio base sale solo de las tarifas. La franja queda retenida (TBC) hasta que expire o el cliente pague.",
      "When creating it you pick client, boat and date from the free fleet in your agreements, choose the time slot, agency margin and currency (EUR, USD or GBP); the base price comes from rates automatically. The slot is held (TBC) until it expires or the client pays.",
    ),
    paso(
      "repetir-ultima",
      "Repetir última reserva",
      "Repeat last reservation",
      "Si el cliente vuelve, el alta destaca su última reserva (fecha, franja, base y margen). «Repetir última reserva» precarga esos datos para cotizar en segundos, sin rehacer el formulario.",
      "If the client returns, the form highlights their last reservation (date, slot, base and margin). «Repeat last reservation» preloads those details so you can quote in seconds, without redoing the form.",
    ),
    paso(
      "comision-acuerdo-propuesta",
      "Comisión del acuerdo en la propuesta",
      "Agreement commission on the proposal",
      "Bajo el margen de agencia (que arranca en 0 €) verás la comisión interna del acuerdo vigente entre tu agencia y el armador del barco: porcentaje pactado e importe estimado sobre el precio base. Es un aviso solo para el agente; el cliente nunca lo ve en su portal.",
      "Below the agency margin (which starts at 0 €) you will see the internal commission of the current agreement between your agency and the boat's owner: agreed percentage and estimated amount on the base price. It is an agent-only notice; the client never sees it in their portal.",
    ),
    paso(
      "acuerdo-sin-firmar-propuesta",
      "Aviso de acuerdo sin firmar",
      "Unsigned agreement warning",
      "Si el barco es de otro armador y el acuerdo entre tu agencia y él no está firmado por las dos partes, el alta muestra un aviso ámbar con el enlace a Acuerdos y bloquea el botón de crear: la franja no puede retenerse en TBC sin acuerdo firmado.",
      "If the boat belongs to another owner and the agreement between your agency and them is not signed by both parties, the form shows an amber notice linking to Agreements and disables the create button: the slot cannot be held as TBC without a signed agreement.",
    ),
    paso(
      "tabla-propuestas",
      "Listado, TBC y chat",
      "List, TBC & chat",
      "La tabla muestra cliente, barco, fecha, franja, total y estado, con el aviso «TBC hasta HH:MM» y el candado para liberarlo a mano. El botón de chat por propuesta lleva el contador de mensajes de WhatsApp sin leer.",
      "The table shows client, boat, date, slot, total and status, with the «TBC until HH:MM» notice and the unlock to release it manually. The per-proposal chat button carries the unread WhatsApp counter.",
    ),
    paso(
      "filtro-propuestas-flota",
      "Filtro Activas / Todas (vista de flota)",
      "Active / All filter (fleet view)",
      "Si eres armador o administrador, tus Propuestas reúnen también las que crean las agencias colaboradoras sobre tu flota. «Activas» deja solo las propuestas vivas (borrador, enviada y aceptada) y «Todas» muestra el histórico completo, incluidas las rechazadas y expiradas.",
      "If you are a fleet owner or administrator, your Proposals also gather those created by collaborating agencies on your fleet. «Active» keeps only live proposals (draft, sent and accepted) and «All» shows the full history, including rejected and expired ones.",
    ),
    paso(
      "origen-propuesta",
      "Origen de la propuesta",
      "Proposal origin",
      "La pastilla verde «Directo» indica que la propuesta salió de una empresa de tu flota; la violeta lleva el nombre de la agencia colaboradora que la trajo. En cuentas de agencia el origen es siempre la propia agencia y la pastilla no se muestra.",
      "The green «Direct» pill means the proposal came from a company in your fleet; the purple one carries the name of the collaborating agency that brought it. In agency accounts the origin is always the agency itself and the pill is hidden.",
    ),
    paso(
      "chat-propuesta",
      "Chat de WhatsApp de la propuesta",
      "Proposal WhatsApp chat",
      "El botón de chat de cada propuesta abre el hilo real de WhatsApp del teléfono del cliente: muestra los mensajes entrantes y salientes del número Meta de la empresa activa, pone a cero los no leídos, permite responder sin salir de Propuestas y enlaza a la bandeja completa. Si el cliente no tiene teléfono, avisa en lugar de abrir un chat vacío. Solo lo ven Joel VIP, Marc y el administrador; el agente simple no ve el botón.",
      "The chat button on each proposal opens the client phone's real WhatsApp thread: it shows incoming and outgoing messages from the active company's Meta number, clears the unread badge, lets you reply without leaving Proposals and links to the full inbox. If the client has no phone it shows a notice instead of an empty chat. Only Joel VIP, Marc and the administrator see it; simple agents don't get the button.",
    ),
    paso(
      "ficha-vip",
      "Ficha PDF white-label (solo agente VIP, Brief v1.0)",
      "White-label PDF fact sheet (VIP agent only, Brief v1.0)",
      "Si tu empresa es agencia con nivel VIP (o eres administrador), cada propuesta muestra el icono de ficha junto al enlace del cliente: abre una hoja A4 vertical con el barco (descripción, capacidad, modalidad de tarifa, incluidos de serie y galería) pintada solo con tu logo, tu color y tus datos de contacto comercial, sin marca de la plataforma. El botón «Imprimir / Guardar PDF» abre el diálogo del navegador para guardarla como PDF. El agente simple y la tripulación no ven este botón ni pueden abrir la ruta.",
      "If your company is a VIP-level agency (or you are the administrator), every proposal shows the fact-sheet icon next to the client link: it opens a portrait A4 sheet with the boat (description, capacity, rate plan, standard inclusions and gallery) branded only with your logo, your colour and your commercial contact details, with no platform branding. The «Print / Save PDF» button opens the browser dialog to save it as PDF. Simple agents and crew never see this button and cannot open the route.",
    ),
    paso(
      "enviar-cliente",
      "Enviar enlace al cliente",
      "Send the link to the client",
      "«Enviar al cliente» copia el enlace del portal: el cliente ve el desglose real (con el aviso de modalidad de tarifa), paga el depósito con tarjeta y la reserva nace confirmada. Nunca crees la reserva a mano antes del cobro.",
      "«Send to client» copies the portal link: the client sees the real breakdown (with the rate-plan notice), pays the deposit by card and the reservation is born confirmed. Never create the reservation manually before payment.",
    ),
  ],
  "/dashboard/leads": [
    paso(
      "cabecera-seccion",
      "Leads (CRM)",
      "Leads (CRM)",
      "Aquí aterriza cada solicitud: bienvenida automática por email/WhatsApp, análisis IA y conversión a propuesta en un clic. El botón de la cabecera reabre esta guía cuando quieras.",
      "Every enquiry lands here: automatic welcome by email/WhatsApp, AI analysis and one-click conversion to proposal. The header button reopens this guide whenever you want.",
    ),
    paso(
      "enlace-captacion",
      "Enlace público de captación",
      "Public capture link",
      "Este es tu formulario público: pégalo en Instagram, tu web o WhatsApp. Cada solicitud entra en este CRM con su «¿cómo nos conoció?» y, si el cliente lo indica, su presupuesto estimado (€), y avisa en la campana, sin que nadie tenga que teclearla.",
      "This is your public form: paste it in Instagram, your website or WhatsApp. Every enquiry enters this CRM with its «how did you hear about us?» and, if the client fills it in, their estimated budget (€), and pings the bell, with no manual typing.",
    ),
    paso(
      "tabla-leads",
      "Proveniencia y referidos",
      "Source & referrals",
      "Cada fila muestra la pastilla de proveniencia (y el detalle si el canal es «Otro»), quién refiere al cliente y, cuando está informado, el presupuesto estimado en euros. El lápiz corrige proveniencia y referido sin borrar el lead; así Reportes cuadra de verdad.",
      "Each row shows the source pill (plus the detail when the channel is «Other»), who referred the client and, when given, the estimated budget in euros. The pencil fixes source and referral without deleting the lead; that keeps Reports honest.",
    ),
    paso(
      "asistente-ia",
      "Asistente IA editable",
      "Editable AI assistant",
      "«Analizar» puntúa el perfil (temperatura y score), explica el análisis interno y propone un mensaje de WhatsApp editable usando también el presupuesto estimado como contexto: ajústalo, cópialo y envíalo por tu canal habitual. Después, «Convertir a Propuesta» abre el asistente de conversión.",
      "«Analyse» scores the profile (temperature and score), explains its internal analysis and drafts an editable WhatsApp message also using the estimated budget as context: tweak it, copy it and send it through your usual channel. Then «Convert to Proposal» opens the conversion assistant.",
    ),
  ],
  "/dashboard/clients": [
    paso(
      "cabecera-seccion",
      "Directorio de clientes",
      "Client directory",
      "La base de clientes de tu agencia, con consentimiento RGPD. Cada alta manual («Añadir Nuevo Cliente») guarda nombre, contacto y proveniencia para que Reportes y el historial funcionen desde el primer día.",
      "Your agency's client base, with GDPR consent. Every manual signup («Add New Client») stores name, contact and source so Reports and history work from day one.",
    ),
    paso(
      "insignia-recurrente",
      "Insignia de cliente recurrente",
      "Repeat-client badge",
      "Junto al nombre ves la proveniencia, quién lo refirió y, cuando acumula 2 o más reservas, la insignia dorada «Cliente recurrente (n reservas)». Es la señal para repetir última reserva en Propuestas.",
      "Next to the name you see the source, who referred them and, from 2 reservations up, the gold «Repeat client (n reservations)» badge. That is your cue to repeat the last reservation in Proposals.",
    ),
    paso(
      "origen-cliente",
      "Origen del cliente y contadores",
      "Client origin and counters",
      "En la vista de flota de un armador o administrador, cada cliente muestra su origen: «Directo» si es cartera propia o el nombre de la agencia colaboradora dueña del cliente, junto al número de reservas y propuestas. Los clientes de agencias colaboradoras se abren en solo lectura: se consultan pero se editan desde su agencia.",
      "In a fleet owner's or administrator's fleet view, every client shows its origin: «Direct» for your own portfolio or the name of the collaborating agency owning the client, next to the number of reservations and proposals. Clients from collaborating agencies open read-only: you can inspect them but they are edited from their agency.",
    ),
    paso(
      "aviso-flota-solo-lectura",
      "Aviso de solo lectura",
      "Read-only notice",
      "Este aviso recuerda que la vista de flota es de consulta: no aparece «Añadir cliente» ni el lápiz de edición, porque el alta y la edición de clientes se hacen desde la agencia que los gestiona.",
      "This notice reminds you that the fleet view is for consultation: neither «Add client» nor the edit pencil appears, because creating and editing clients is done from the agency that manages them.",
    ),
    paso(
      "historial-cliente",
      "Historial de reservas",
      "Reservation history",
      "El botón de reloj abre el historial: reservas del cliente con barco, fecha, franja, importe y estado. Aquí confirmas de un vistazo si es un cliente nuevo o un recurrente al que cuidar.",
      "The clock button opens the history: the client's reservations with boat, date, slot, amount and status. Here you can tell at a glance whether they are new or a repeat client to look after.",
    ),
    paso(
      "alerta-contratiempos",
      "Alerta de contratiempos",
      "Incident alert",
      "Si el cliente acumula contratiempos (no-shows, averías, retrasos) aparece la alerta roja con el contador. El historial los lista con tipo, resolución y fuerza mayor: revisa antes de aceptar una nueva reserva.",
      "If the client piles up incidents (no-shows, breakdowns, delays) the red alert shows the count. The history lists them with type, resolution and force majeure: check before accepting a new reservation.",
    ),
  ],
  "/dashboard/reservations": [
    paso(
      "cabecera-seccion",
      "Reservas del itinerario",
      "Itinerary reservations",
      "Todas las salidas confirmadas y pendientes de tu empresa. El botón de la cabecera reabre esta guía; mientras dura el recorrido solo se puede tocar el bloque iluminado.",
      "All confirmed and pending departures for your company. The header button reopens this guide; while the tour runs, only the highlighted block can be tapped.",
    ),
    paso(
      "toggle-vista",
      "Toggle Lista / Calendario",
      "List / Calendar toggle",
      "Alterna entre la lista operativa y el itinerario Día/Semana/Mes con filtros Todas/Pendientes/Completadas. En calendario, cada evento abre su resumen rápido con barco, titular, pasajeros e importe.",
      "Switch between the operational list and the Day/Week/Month itinerary with All/Pending/Completed filters. In calendar view, each event opens its quick summary with boat, holder, passengers and amount.",
    ),
    paso(
      "tabla-reservas",
      "Pagado vs falta",
      "Paid vs remaining",
      "La lista muestra las reservas operativas del año elegido (cliente, barco, fecha, franja, total y estado), con el desglose pagado/falta por reserva. Desde el ojo abres el detalle completo: pasajeros, tareas, extras, contrato, incidencias, propinas y cancelación.",
      "The list shows the live bookings of the chosen year (client, boat, date, slot, total and status), with the paid/remaining breakdown per reservation. The eye opens the full detail: passengers, tasks, extras, contract, incidents, tips and cancellation.",
      '[data-tour-tab="vista-lista"]',
    ),
    paso(
      "archivo-anual-reservas",
      "Vista y año: operativas vs archivo histórico",
      "View and year: live vs history archive",
      "Elige vista y año. «Operativas» trae por defecto solo las reservas vivas del año calendario en curso y el desplegable de año cambia el ejercicio (se llena solo: años con reservas en BD más el año actual y el siguiente, así 2028, 2029… aparecen sin tocar código). «Archivo histórico» abre las reservas importadas de los PDF con filtro rápido por año (Todos / 2026 / 2025 / 2024 / 2023…) y búsqueda libre por cliente, barco, agente, ocasión, extras, IVA/combustible, bebidas o depósito/saldo; el ojo abre la ficha completa del PDF.",
      "Pick the view and the year. «Live» shows by default only the live bookings of the current calendar year and the year dropdown switches the season (it fills itself: years with bookings in the database plus the current and next year, so 2028, 2029… show up without touching code). «History archive» opens the bookings imported from the PDFs with quick year filters (All / 2026 / 2025 / 2024 / 2023…) and free search by client, boat, agent, occasion, extras, VAT/fuel, drinks or deposit/balance; the eye opens the full PDF record.",
    ),
    paso(
      "origen-reserva",
      "Origen de la reserva",
      "Reservation origin",
      "En la vista de flota del armador o administrador, cada reserva lleva la pastilla de origen: «Directo» si nació de una propuesta de tu flota, o el nombre de la agencia colaboradora que la vendió.",
      "In the fleet owner's or administrator's fleet view, every reservation carries the origin pill: «Direct» if it came from a proposal of your fleet, or the name of the collaborating agency that sold it.",
    ),
    paso(
      "cobro-deposito-broker",
      "Depósito de broker (solo agencias, 0044)",
      "Broker deposit (agencies only, 0044)",
      "Si tu empresa es agencia, aquí declaras la transferencia que el broker envía por una reserva: eliges la reserva, el importe, el método, la referencia y la fecha. Queda como «pendiente de verificar» hasta que un administrador la apruebe o la rechace (con motivo); abajo ves tus últimos 10 depósitos y su estado. Si tu empresa no es agencia, este bloque no aparece.",
      "If your company is an agency, here you declare the bank transfer the broker sends for a booking: pick the reservation, amount, method, reference and date. It stays «pending verification» until an administrator approves or rejects it (with reason); below you see your last 10 deposits and their status. If your company is not an agency, this block is hidden.",
    ),
    paso(
      "deposito-bloqueado",
      "Depósito bloqueado hasta firmar el acuerdo (0047)",
      "Deposit locked until the agreement is signed (0047)",
      "Si tu agencia aún no tiene un acuerdo vigente firmado por las dos partes, el formulario de depósito se sustituye por esta tarjeta ámbar con el motivo del bloqueo y el acceso directo a «Acuerdos con agencias». Cuando el armador y la agencia firman, el formulario vuelve a estar disponible al recargar la pantalla.",
      "If your agency does not yet have a valid agreement signed by both parties, the deposit form is replaced by this amber card with the reason for the lock and a direct link to «Agency agreements». Once the owner and the agency sign it, the form becomes available again when you reload the page.",
    ),
    paso(
      "pase-qr",
      "Pase QR de embarque (tras la firma)",
      "Boarding QR pass (after signing)",
      "En el detalle verás el contrato a nombre del capitán y, solo cuando el cliente lo firme en su portal, el QR real de embarque con el titular, el capitán y los acompañantes. Antes de la firma verás «Pendiente de firma» y ningún QR. El capitán lo valida en Operación o Vista Capitán y lanza el check-in.",
      "In the detail you will see the contract in the captain's name and, only once the client signs it in their portal, the real boarding QR with the holder, the captain and companions. Before signing you will see «Pending signature» and no QR. The captain validates it in Operation or Captain View and starts check-in.",
    ),
    paso(
      "checklist-reserva",
      "Pestaña Preparación: checklist del día anterior (0036)",
      "Preparation tab: day-before checklist (0036)",
      "El detalle tiene pestaña «Preparación» con la checklist del día anterior: incluidos de serie del barco y extras añadidos en la pestaña Extras. La tripulación asignada marca cada ítem con su nombre y la hora; el registro queda aunque se cancele. Si no aparece nada, define los incluidos en Flota → Editar barco.",
      "The detail has a «Preparation» tab with the day-before checklist: the boat's standard inclusions plus extras added in the Extras tab. Assigned crew tick each item with their name and time; the record stays even if cancelled. If nothing shows, define inclusions in Fleet → Edit boat.",
      ['[data-tour-tab="detalle-reserva"]', '[data-tour-tab="reserva-checklist"]'],
    ),
    paso(
      "cancelacion-reserva",
      "Cancelaciones y reembolsos",
      "Cancellations & refunds",
      "La pestaña Cancelación calcula el % según tu política (y el reembolso íntegro con tasa incluida si cancela el armador), reembolsa en Stripe por cada cuenta, anula la comisión si aplica y libera la franja en una sola operación atómica.",
      "The Cancellation tab computes the % from your policy (and the full refund including the fee when the owner cancels), refunds via Stripe per account, voids the commission if applicable and releases the slot in one atomic operation.",
      '[data-tour-tab="reserva-cancelacion"]',
    ),
    paso(
      "historial-movimientos",
      "Historial unificado de movimientos",
      "Unified movements history",
      "Al pie de la pantalla, la línea de tiempo recoge reservas, pagos, comisiones, cancelaciones e incidencias con importe, actor y fecha. Es la foto única para cuadrar caja sin saltar entre pantallas.",
      "At the foot of the screen, the timeline collects reservations, payments, commissions, cancellations and incidents with amount, actor and date. It is the single snapshot for reconciling cash without hopping between screens.",
    ),
    paso(
      "abrir-importador",
      "Importar histórico 2023-2026 (0051)",
      "Import 2023-2026 history (0051)",
      "Solo administrador de plataforma o miembro activo de la empresa armadora: abre el importador de libros de reservas de temporadas pasadas. Cargas un PDF (o pegas su texto), revisas las filas detectadas y las confirmas; las reservas entran marcadas como «Histórica» (pastilla ámbar), sin bloquear disponibilidad ni disparar emails. Solo se importan barcos de tu empresa activa y reimportar el mismo archivo omite lo ya cargado.",
      "Platform administrator or active member of the owning company only: opens the importer for past-season booking books. You upload a PDF (or paste its text), review the detected rows and confirm them; bookings are stored flagged as «Historic» (amber pill), without blocking availability or triggering emails. Only boats of your active company can be imported and re-importing the same file skips what is already loaded.",
    ),
    paso(
      "abrir-alta-manual",
      "Alta manual de reserva 2027 (0051)",
      "Manual booking entry 2027 (0051)",
      "Solo administrador de plataforma o miembro activo de la empresa armadora: crea a mano una reserva viva (temporada 2027 en adelante) eligiendo barco, fecha y franja oficial del tramo vigente, un cliente existente o uno nuevo (nombre, email, teléfono), importe y estado. La reserva se comporta como cualquier otra: ocupa la franja, genera checklist y permite su seguimiento normal.",
      "Platform administrator or active member of the owning company only: manually creates a live booking (2027 season onwards) by picking boat, date and the official slot of the current season block, an existing or new client (name, email, phone), amount and status. The booking behaves like any other: it holds the slot, generates the checklist and follows the normal flow.",
    ),
    paso(
      "importador-historico",
      "Asistente de importación en 3 pasos",
      "3-step import wizard",
      "Paso 1: sube el PDF o pega el texto. Paso 2: el revisor lista las filas detectadas con avisos (fechas, importes, barco o franja dudosos) y puedes corregirlas o descartarlas. Paso 3: confirmar crea la reserva y, si el cliente no existe, su ficha. Al terminar verás el resumen de importadas, omitidas y clientes creados.",
      "Step 1: upload the PDF or paste its text. Step 2: the reviewer lists detected rows with warnings (doubtful dates, amounts, boat or slot) and you can fix or discard them. Step 3: confirming creates the booking and, if the client does not exist, their record. At the end you see the summary of imported, skipped and newly created clients.",
      '[data-seccion-tour="abrir-importador"]',
    ),
    paso(
      "alta-manual",
      "Formulario de alta manual",
      "Manual entry form",
      "Elige barco y fecha (desde hoy): la lista de franjas se recarga con el horario oficial del tramo de temporada vigente (2027) para esa fecha y barco, y solo cae al catálogo general si la fecha queda fuera de todo tramo. Si ya hay una reserva viva en esa franja, el sistema lo avisa. Selecciona un cliente del directorio o escribe los datos de uno nuevo; el sistema reutiliza la ficha si el email o el teléfono ya existen. Cierra con importe total, moneda (EUR, USD o GBP), estado (pendiente o confirmada), notas opcionales y, si lo conoces, el capitán de la salida. La casilla «Contrato ya firmado externamente» viene marcada por defecto: el QR de embarque queda disponible al instante; desmárcala si el cliente debe firmar el contrato en su portal.",
      "Pick boat and date (from today): the slot list reloads with the official schedule of the current season block (2027) for that date and boat, and only falls back to the general catalogue when the date lies outside every block. If a live booking already holds that slot, the system warns you. Select a client from the directory or type a new one; the system reuses the record if the email or phone already exists. Finish with total amount, currency (EUR, USD or GBP), status (pending or confirmed), optional notes and, if known, the departure skipper. The «Contract already signed externally» tick box defaults to checked: the boarding QR is available immediately; untick it if the client must sign the contract in their portal.",
      '[data-seccion-tour="abrir-alta-manual"]',
    ),
  ],
  "/dashboard/operacion": [
    paso(
      "cabecera-seccion",
      "Operación diaria",
      "Daily operation",
      "El tablero del día: salidas con barco, franja, titular, pasajeros, extras, equipo y pendiente de cobro. Arriba cambias de día y alternas Lista/Calendario; abajo trabajas cada salida.",
      "The daily board: departures with boat, slot, holder, passengers, extras, crew and pending collection. At the top you switch day and toggle List/Calendar; below you work each departure.",
    ),
    paso(
      "toggle-vista",
      "Lista o calendario Día/Semana/Mes",
      "List or Day/Week/Month calendar",
      "La vista Lista trabaja el día elegido; el Calendario (`ItinerarioCalendar`) muestra Día, Semana o Mes con filtros y carga por rango. «Ver el día completo» desde un evento vuelve a la Lista de ese día.",
      "List view works the chosen day; the Calendar (`ItinerarioCalendar`) shows Day, Week or Month with filters and range loading. «See the full day» from an event returns to that day's List.",
    ),
    paso(
      "escaner-qr",
      "Escaneo QR de embarque",
      "Boarding QR scan",
      "Escanea el QR del pase o pega su enlace: el validador confirma barco, fecha y franja bajo tus permisos y puede lanzar el check-in. Si el código no es tuyo, no aparece ninguna reserva.",
      "Scan the pass QR or paste its link: the validator confirms boat, date and slot under your permissions and can start check-in. If the code is not yours, no reservation appears.",
    ),
    paso(
      "tripulacion-multiple",
      "Tripulación múltiple (THE TRIBE)",
      "Multiple crew (THE TRIBE)",
      "Además del capitán, puedes añadir tripulantes adicionales (marinero, azafata, otro) con el selector de «Tripulante adicional». Cada tripulante se guarda en la salida, aparece en «Equipo asignado» y puedes quitarlo con su pastilla de nombre.",
      "In addition to the captain, you can add extra crew members (sailor, stewardess, other) with the «Extra crew» selector. Each member is saved to the departure, appears under «Assigned team» and can be removed with their name pill.",
      '[data-seccion-tour="tripulacion-multiple"]',
    ),
    paso(
      "asignacion-trabajador",
      "Asignación sin solapes",
      "Assignment without overlaps",
      "Asigna capitán o tripulación por salida: el sistema bloquea solapes multiempresa, días libres y documentación caducada, y avisa al trabajador. Nunca asignes a ciegas: la comprobación es automática.",
      "Assign captain or crew per departure: the system blocks cross-company overlaps, days off and expired documents, and notifies the worker. Never assign blindly: the check is automatic.",
      '[data-tour-tab="vista-lista"]',
    ),
    paso(
      "contratiempos-operacion",
      "Declarar contratiempos",
      "Report incidents",
      "Desde «Reportar incidencia» declaras meteorología, no-show, avería o retraso con su resolución (reembolso, sin reembolso, fuerza mayor…). Agencia y armador reciben el aviso y queda en el historial del cliente.",
      "From «Report incident» you declare weather, no-show, breakdown or delay with its resolution (refund, no refund, force majeure…). Agency and owner are notified and it stays in the client's history.",
      '[data-tour-tab="vista-lista"]',
    ),
    paso(
      "checkin-operacion",
      "Check-in con firma y cobro de saldo",
      "Check-in with signature & balance collection",
      "El check-in registra pasajeros y firma el contrato (la reserva pasa a «en curso»). El saldo pendiente se cobra en efectivo o TPV desde la misma tarjeta; al cobrar, la reserva se completa.",
      "Check-in records passengers and signs the contract (the reservation moves to «in progress»). The pending balance is collected by cash or card terminal from the same card; once collected, the reservation completes.",
      '[data-tour-tab="vista-lista"]',
    ),
  ],
  "/dashboard/capitan": [
    paso(
      "cabecera-seccion",
      "Vista Capitán: tu día",
      "Captain View: your day",
      "Solo ves tus salidas asignadas: nunca precios, comisiones ni márgenes (v3 §3.2). El cambio de fecha de arriba mueve el día; «Hoy» vuelve al momento actual.",
      "You only see your assigned departures: never prices, commissions or margins (v3 §3.2). The date switcher above moves the day; «Today» returns to right now.",
    ),
    paso(
      "toggle-vista",
      "Vistas Día / Semana / Mes",
      "Day / Week / Month views",
      "El toggle Lista/Calendario alterna tu día operativo con el itinerario completo. En calendario navegas por Día, Semana o Mes y filtras por estado; cada evento abre su resumen sin importes de venta.",
      "The List/Calendar toggle switches between your operational day and the full itinerary. In calendar view you browse Day, Week or Month and filter by status; each event opens its summary with no sale amounts.",
    ),
    paso(
      "escaner-qr",
      "Escaneo QR y check-in",
      "QR scan & check-in",
      "Escanea el pase del cliente (QR o enlace pegado) para validar la salida y hacer el check-in con firma de pasajeros directamente desde aquí, sin pasar por la oficina.",
      "Scan the client pass (QR or pasted link) to validate the departure and perform check-in with passenger signing right from here, with no office detour.",
    ),
    paso(
      "cobro-saldo",
      "Cobro de saldo",
      "Balance collection",
      "El pendiente de cobro es el único importe que ves. Cóbalo en efectivo o TPV desde tu tarjeta: al registrarlo, la reserva se marca completada y el importe sale de tu lista de pendientes.",
      "The pending balance is the only amount you see. Collect it by cash or card terminal from your card: once recorded, the reservation is marked completed and the amount leaves your pending list.",
    ),
    paso(
      "cierre-inventario",
      "Cierre de inventario de carga (0044)",
      "Loading inventory close (0044)",
      "Antes de salir repasa el paquete base del barco: se calcula necesario − sobrante = a cargar con los pasajeros de la salida. El sobrante viene precargado del último cierre del barco; marca lo que llevas cargado, anota sustitutos o notas y pulsa «Cerrar inventario de carga». Si la carga baja del 100 % aparece el aviso y puedes pedir reposición a Runner con «Solicitar reposición».",
      "Before leaving, review the boat's base package: necesario − sobrante = a cargar is computed from the departure's passengers. Leftovers are pre-filled from the boat's last close; tick what you have loaded, add substitutes or notes and press «Cerrar inventario de carga». If loading drops below 100% a warning shows and you can ask Runner for a restock with «Solicitar reposición».",
    ),
    paso(
      "checklist-capitan",
      "Checklist del día anterior (0036)",
      "Day-before checklist (0036)",
      "En cada salida asignada ves la checklist de preparación: incluidos de serie del barco y extras de la reserva. Marca cada ítem la víspera; queda registrado con tu nombre y la hora. Solo ves las salidas donde estás asignado como tripulación.",
      "On each assigned departure you see the preparation checklist: the boat's standard inclusions and the booking extras. Tick each item the day before; it is recorded with your name and the time. You only see departures where you are assigned crew.",
      '[data-tour-tab="vista-lista"]',
    ),
    paso(
      "propinas-capitan",
      "Propinas privadas",
      "Private tips",
      "Tu enlace/QR de propinas va directo a tu método (PayPal, Revolut, Bizum…): el importe lo cobras tú, sin pasar por la plataforma. Las propinas que registras son privadas: solo las ves tú.",
      "Your tip link/QR goes straight to your method (PayPal, Revolut, Bizum…): you collect the amount yourself, bypassing the platform. The tips you record are private: only you see them.",
      '[data-tour-tab="vista-lista"]',
    ),
  ],
  "/dashboard/comisiones": [
    paso(
      "cabecera-seccion",
      "Comisiones mensuales",
      "Monthly commissions",
      "Cada armador tiene su propia cuenta por mes: no se mezclan saldos. Las pastillas de la cabecera confirman si pagas (armador) o cobras (agencia) y con qué empresa trabajas.",
      "Each owner has their own account per month: balances never mix. The header pills confirm whether you pay (owner) or collect (agency) and which company you are working with.",
    ),
    paso(
      "cuentas-comisiones",
      "Cuentas separadas por armador y mes",
      "Separate accounts per owner and month",
      "Cada bloque es una cuenta independiente con meses plegables: base, %, importe, pago y referencia por comisión. Arriba ves el total pendiente y el histórico liquidado confirmado por la agencia.",
      "Each block is an independent account with collapsible months: base, %, amount, payment and reference per commission. At the top you see the pending total and the settled history confirmed by the agency.",
    ),
    paso(
      "abonos-comisiones",
      "Registro de abonos con comprobante",
      "Instalments with receipt",
      "«Registrar pago / abono» acepta el total pendiente o un importe parcial, con método y comprobante bancario opcional (PDF/imagen). El abono del armador nace «pendiente de verificación» y no suma hasta que la agencia lo confirma.",
      "«Record payment / instalment» accepts the full pending amount or a partial one, with method and optional bank receipt (PDF/image). Owner instalments start as «pending verification» and do not count until the agency confirms them.",
    ),
    paso(
      "verificacion-abonos",
      "Verificación, rechazo y retractación",
      "Verification, rejection & retraction",
      "La agencia abre «Verificar abono», revisa el comprobante y confirma (liquida al instante, con tope en el total) o rechaza con motivo visible para el armador. Si hubo un error, confirmar un abono rechazado lo retracta y lo liquida.",
      "The agency opens «Verify instalment», checks the receipt and confirms (settles instantly, capped at the total) or rejects it with a reason visible to the owner. If there was a mistake, confirming a rejected instalment retracts it and settles it.",
      ['[data-tour-tab="mes-comisiones"]', '[data-tour-tab="historial-abonos-comisiones"]'],
    ),
    paso(
      "historial-movimientos",
      "Historial unificado",
      "Unified history",
      "La línea de tiempo final recoge cada movimiento de comisiones con importe, actor y fecha. Úsala para cuadrar el mes antes de liquidar el siguiente.",
      "The final timeline collects every commission movement with amount, actor and date. Use it to reconcile the month before settling the next one.",
    ),
  ],
  "/dashboard/finanzas": [
    paso(
      "cabecera-seccion",
      "Finanzas de empresa (solo Marc y admin)",
      "Company finances (Marc & admin only)",
      "Contabilidad del armador: ingresos cobrados, comisiones, gastos, pagos a empleados y beneficio neto. Esta pantalla solo la ven Marc (empresa armadora con permiso financiero) y el administrador de plataforma; el resto del equipo ni siquiera la ve en el menú.",
      "Owner accounting: collected income, commissions, expenses, employee payments and net profit. Only Marc (owner company with finance permission) and the platform administrator can see this screen; the rest of the team does not even see it in the menu.",
    ),
    paso(
      "filtros-finanzas",
      "Periodo y barco",
      "Period & boat",
      "Elige año (Todos o cualquier año disponible: la lista se llena desde la base de datos y siempre suma el año en curso y el siguiente, así 2028, 2029… aparecen solos), mes (ajusta el rango automáticamente) o edita Desde/Hasta; el filtro de barco recalcula KPIs, rentabilidad y listados. Marca «Incluir históricas» para sumar las reservas importadas 2023–2026 (su total por fecha de servicio) a ingresos y rentabilidad. Todo lo de la pantalla se mueve con este rango.",
      "Pick a year (All or any available year: the list is filled from the database and always adds the current and next year, so 2028, 2029… show up on their own), a month (the range auto-adjusts) or edit From/To; the boat filter recalculates KPIs, profitability and lists. Tick «Include historic» to add imported 2023–2026 bookings (their total by service date) to income and profitability. Everything on screen follows this range.",
    ),
    paso(
      "resumen-finanzas",
      "Resumen del periodo y años históricos",
      "Period summary and historic years",
      "Tarjetas KPI del rango elegido. En un año de archivo histórico (anterior al año en curso) solo se pintan las que tienen registros reales: comisiones, gastos operativos y pagos a empleados se ocultan si están a 0,00 € y el subtítulo avisa «Archivo histórico · sin contabilidad de gastos/nóminas cargada para este año». En el año en curso y en los futuros se muestran todas las tarjetas contables.",
      "The KPI cards for the chosen range. In a history-archive year (before the current year) only the ones with real records are shown: commissions, operating expenses and employee payments hide when at €0.00 and the subtitle reads «Archivo histórico · sin contabilidad de gastos/nóminas cargada para este año». In the current and future years every accounting card is shown.",
    ),
    paso(
      "rentabilidad-barco",
      "Rentabilidad por barco",
      "Profitability by boat",
      "Por cada barco: ingresos cobrados (pagos completados de sus reservas) menos gastos asignados a ese barco y menos comisiones devengadas. El neto en verde/ámbar te dice qué barcos ganan dinero.",
      "Per boat: collected income (completed payments from its reservations) minus expenses assigned to that boat and minus accrued commissions. The green/amber net tells you which boats make money.",
    ),
    paso(
      "rentabilidad-agente",
      "Rentabilidad por agente pagador",
      "Profitability by paying agent",
      "Comisiones devengadas y ya pagadas agrupadas por agencia, con su nivel THE TRIBE: Joel es VIP (IMA Club) y los agentes externos de Marc son simples. Útil para ver quién paga y quién se retrasa.",
      "Accrued and already-paid commissions grouped by agency, with their THE TRIBE level: Joel is VIP (IMA Club) and Marc's external agents are simple. Handy to see who pays and who lags behind.",
    ),
    paso(
      "formulario-gasto",
      "Registrar un gasto",
      "Record an expense",
      "Categoría (combustible, amarre, mantenimiento…), concepto, importe, fecha y barco opcional. Queda en «Gastos» y descuenta del beneficio neto del periodo al instante.",
      "Category (fuel, mooring, maintenance…), description, amount, date and optional boat. It lands in «Expenses» and deducts from the period net profit instantly.",
    ),
    paso(
      "formulario-pago-empleado",
      "Registrar un pago a empleado",
      "Record an employee payment",
      "Elige al trabajador de tu empresa, tipo (nómina, complemento, bono, reembolso u otro), importe y fecha. Nace como pendiente: márcalo como pagado cuando lo abones.",
      "Pick a worker from your company, type (payroll, top-up, bonus, reimbursement or other), amount and date. It starts as pending: mark it as paid once you pay it out.",
    ),
    paso(
      "resumen-categorias",
      "Gastos por categoría",
      "Expenses by category",
      "Suma del periodo agrupada por categoría: el primer vistazo para ver adónde va el dinero (combustible suele mandar).",
      "Period total grouped by category: your first glance at where the money goes (fuel usually leads).",
    ),
    paso(
      "lista-gastos",
      "Gastos del periodo",
      "Period expenses",
      "Todos los gastos del rango (y barco) elegido, con su factura enlazada si la hay. Puedes eliminar cualquiera; el KPI y el resumen se recalculan.",
      "Every expense in the chosen range (and boat), with its invoice linked when present. You can delete any of them; KPIs and summaries recalculate.",
    ),
    paso(
      "lista-pagos-empleados",
      "Pagos a empleados y estados",
      "Employee payments & states",
      "Cada pago con su estado: pendiente (puedes marcarlo pagado o cancelarlo), pagado o cancelado. Los pagos también aparecen en el historial de cada trabajador.",
      "Each payment with its state: pending (you can mark it paid or cancel it), paid or cancelled. Payments also appear in each worker's history.",
    ),
    paso(
      "reintentar-carga",
      "Aviso de error y botón Reintentar",
      "Error notice & Retry button",
      "Si la carga falla (red, permisos o sesión caducada) la pantalla ya no se queda «Cargando»: muestra el motivo en rojo y un botón «Reintentar» que repite las consultas del periodo sin recargar la página. Si el aviso habla de sesión, vuelve a iniciar sesión.",
      "If loading fails (network, permissions or an expired session) the screen no longer stays on «Loading»: it shows the reason in red plus a «Retry» button that re-runs the period queries without reloading the page. If the notice mentions the session, sign in again.",
      // Sin `prepararSelector`: el ancla solo existe cuando hay error, así que
      // el paso se muestra centrado en una carga normal y enfoca el botón si falla.
    ),
  ],
  "/dashboard/whatsapp": [
    paso(
      "cabecera-seccion",
      "Bandeja WhatsApp (solo Joel VIP, Marc y admin)",
      "WhatsApp inbox (Joel VIP, Marc & admin only)",
      "Los mensajes de clientes de la empresa activa entran aquí en vivo desde el webhook de Meta. Solo la ven el admin de plataforma, Marc (empresa armadora) y Joel (agencia VIP); el agente simple y la tripulación no la ven ni en el menú.",
      "Client messages for the active company arrive here live from the Meta webhook. Only the platform admin, Marc (owner company) and Joel (VIP agency) can see it; simple agents and crew don't even see it in the menu.",
    ),
    paso(
      "lista-conversaciones",
      "Conversaciones con no leídos",
      "Conversations with unread badges",
      "Cada hilo es un cliente (teléfono) de tu empresa: nombre o número, último mensaje y contador de no leídos. Pulsa una conversación para abrir su hilo y marcarla como leída.",
      "Each thread is a client (phone number) of your company: name or number, last message and unread counter. Click a conversation to open its thread and mark it read.",
    ),
    paso(
      "hilo-conversacion",
      "Hilo de la conversación",
      "Conversation thread",
      "Los globos azules son los mensajes del cliente y los verdes tus respuestas, con su hora. Al abrir el hilo se pone al día el contador de no leídos.",
      "Blue bubbles are the client's messages and green ones your replies, each with its time. Opening the thread clears its unread counter.",
    ),
    paso(
      "responder-whatsapp",
      "Responder por WhatsApp",
      "Reply over WhatsApp",
      "Escribe y pulsa «Enviar»: el mensaje sale por la API de Meta y queda guardado en el hilo como saliente. Puedes responder desde aquí o desde el chat de la propuesta en Propuestas: es el mismo hilo y queda el mismo registro.",
      "Type and press «Send»: the message goes out through the Meta API and is stored in the thread as outgoing. You can reply from here or from the proposal chat in Proposals: it is the same thread and the same record.",
    ),
  ],
  "/dashboard/canales": [
    paso(
      "cabecera-seccion",
      "Centro de Canales Externos (Marc, admin y agencias VIP)",
      "External Channels Hub (Marc, admin & VIP agencies)",
      "Conecta tu flota con Click&Boat y Viator sin tocar código: una API key por canal para leer la flota y una URL iCal por barco con tus reservas y TBC en tiempo real. Lo usan Marc (empresa armadora) y el administrador; las agencias VIP (Joel / IMA Club) ven una vista reducida con su API key de agencia y su widget white-label de disponibilidad.",
      "Connect your fleet to Click&Boat and Viator with no code: one API key per channel to read the fleet and one iCal URL per boat with your bookings and live TBC holds. Marc (owner company) and the administrator use it; VIP agencies (Joel / IMA Club) get a reduced view with their agency API key and their white-label availability widget.",
    ),
    paso(
      "crear-api-key",
      "Crear una API key",
      "Create an API key",
      "Ponle nombre al canal («Click&Boat», «Viator») y pulsa «Crear clave». La clave completa se muestra una sola vez: cópiala y guárdala; en la base de datos solo vive su huella SHA-256. Si eres agencia VIP, la clave identifica a tu agencia ante la API de THE TRIBE; el resto de bloques (URLs iCal, webhook y sincronización) son exclusivos del armador.",
      "Name the channel («Click&Boat», «Viator») and press «Create key». The full key is shown only once: copy and keep it; only its SHA-256 hash lives in the database. If you are a VIP agency, the key identifies your agency to THE TRIBE API; the remaining blocks (iCal URLs, webhook and sync) are owner-only.",
    ),
    paso(
      "clave-nueva",
      "Copia tu clave ahora",
      "Copy your key now",
      "Este recuadro verde aparece solo al crear la clave. Pulsa «Copiar clave» y guárdala en tu gestor de contraseñas antes de cerrarlo: si la pierdes, revoca la clave y crea otra.",
      "This green box only appears when the key is created. Press «Copy key» and save it in your password manager before closing it: if you lose it, revoke the key and create a new one.",
    ),
    paso(
      "lista-api-keys",
      "Tus API keys",
      "Your API keys",
      "Cada clave muestra su prefijo, fecha de creación y último uso. Revoca al instante cualquier clave comprometida: dejará de funcionar en el momento y podrás crear una nueva.",
      "Each key shows its prefix, creation date and last use. Revoke any compromised key instantly: it stops working right away and you can create a new one.",
    ),
    paso(
      "feeds-ical",
      "URLs iCal por barco",
      "iCal URLs per boat",
      "Pega la URL .ics de cada barco en Click&Boat/Viator como calendario externo: verán tus reservas confirmadas y los TBC activos como días ocupados, sin doble reserva. Si una URL se filtra, regenera el token del barco.",
      "Paste each boat's .ics URL into Click&Boat/Viator as an external calendar: they will see your confirmed bookings and active TBC holds as busy days, with no double bookings. If a URL leaks, regenerate that boat's token.",
    ),
    paso(
      "feed-entrante-form",
      "Calendarios entrantes (.ics) de tus canales",
      "Inbound channel calendars (.ics)",
      "La conexión es de doble sentido: aquí pegas el enlace .ics que te da Click&Boat, Viator o un tercero, eliges barco y plataforma y pulsas «Añadir y sincronizar». La primera descarga es inmediata y «Sincronizar todos ahora» vuelve a leerlos cuando quieras. Solo se aceptan URLs https públicas.",
      "The connection works both ways: here you paste the .ics link given by Click&Boat, Viator or a third party, pick boat and platform and press «Add & sync». The first download runs right away and «Sync all now» re-reads them whenever you like. Only public https URLs are accepted.",
    ),
    paso(
      "feeds-entrantes",
      "Tus calendarios entrantes",
      "Your inbound calendars",
      "Cada calendario muestra su plataforma, si está activo o pausado, la última descarga con su resumen (franjas bloqueadas, liberadas y errores) y la URL original. Puedes sincronizarlo solo, pausarlo —al pausar se liberan sus bloqueos— o eliminarlo.",
      "Each calendar shows its platform, whether it is active or paused, the last download with its summary (blocked slots, released slots and errors) and the original URL. You can sync it alone, pause it —pausing releases its holds— or delete it.",
    ),
    paso(
      "reservas-externas",
      "Reservas externas recibidas",
      "Inbound external bookings",
      "Lista de las reservas que han entrado por .ics o por el webhook: barco, canal, cliente, fechas y estado. Mientras están «Bloqueando» ocupan las franjas del barco en la disponibilidad y mientras están «TBC temporal» retienen la franja como opción con su hora de vencimiento (se liberan solas al vencer); si el canal las cancela pasan a «Cancelada» y las fechas quedan libres. También salen en tu URL iCal y en la API de flota.",
      "List of bookings that arrived through .ics or the webhook: boat, channel, client, dates and status. While they are «Blocking» they hold the boat's slots in availability and while they are «Temporary TBC» they hold the slot as an option with its expiry time (they release themselves when due); if the channel cancels them they become «Cancelled» and the dates free up. They also appear in your iCal URL and in the fleet API.",
    ),
    paso(
      "guia-webhook",
      "Webhook de reservas y sincronización programada",
      "Bookings webhook & scheduled sync",
      "El webhook (POST /api/canales/reservas) acepta altas, retenciones temporales y cancelaciones con el uid_externo del canal: estado «tbc» retiene las franjas como opción temporal con expira_el (si se omite se suman los minutos TBC de Configuración, 4320 min = 72 h por defecto), «confirmada» bloquea las franjas —y convierte un TBC previo en confirmado— y «cancelada» las libera. También acepta pasajeros, experiencia, extras_ids y moneda: el importe oficial se recalcula en el servidor con la tarifa del barco para esa franja y fecha más los extras de pago seleccionados, y solo si no hay tarifa aplicable se usa el importe recibido como respaldo. Si el TBC trae clave_franja e importe, la respuesta incluye checkout_url (el portal del cliente) para cobrarlo en línea con la moneda indicada (EUR/USD/GBP). Los TBC vencidos se liberan solos cada minuto (job liberar-tbc-externas-cada-minuto) y se ven en ámbar en el calendario. Para los .ics, el cron de Supabase (canales-sincronizar-cada-5m) ya llama a POST /api/canales/sincronizar cada 5 minutos, sin cron externo. Ambas llamadas se autentican con la misma API key en Authorization: Bearer o x-api-key.",
      "The webhook (POST /api/canales/reservas) accepts creations, temporary holds and cancellations keyed by the channel's uid_externo: status «tbc» holds the slots as a temporary option with expira_el (omit it to add the TBC minutes from Settings, 4320 min = 72 h by default), «confirmada» blocks the slots —and turns a previous TBC into a confirmed booking— and «cancelada» releases them. It also accepts pasajeros, experiencia, extras_ids and moneda: the official amount is recalculated on the server from the boat's rate for that slot and date plus the selected paid extras, and only when no rate applies is the received importe kept as a fallback. If the TBC carries clave_franja and importe, the response includes checkout_url (the client portal) to collect it online in the given currency (EUR/USD/GBP). Expired TBC holds release themselves every minute (liberar-tbc-externas-cada-minuto job) and show in amber on the calendar. For .ics feeds, the Supabase cron (canales-sincronizar-cada-5m) already calls POST /api/canales/sincronizar every 5 minutes, no external cron needed. Both calls authenticate with the same API key in Authorization: Bearer or x-api-key.",
    ),
    paso(
      "guia-conexion",
      "Cómo conectar Click&Boat y Viator",
      "How to connect Click&Boat & Viator",
      "Resumen paso a paso: API key y URL .ics para Click&Boat, endpoint de flota con la clave en la cabecera para Viator, lectura en tiempo real de barcos activos con su ficha completa (fotos, ficha técnica extendida, experiencias, horarios por tramos 2027, tarifas, incluidos gratuitos, extras de pago y disponibilidad del rango desde–hasta).",
      "Step-by-step summary: API key and .ics URL for Click&Boat, fleet endpoint with the key in the header for Viator, real-time reading of active boats with their full card (photos, extended technical sheet, experiences, 2027 seasonal time blocks, rates, free inclusions, paid extras and availability for the desde–hasta range).",
    ),
    paso(
      "importar-ics",
      "Importar un .ics a mano",
      "Import an .ics by hand",
      "Para plataformas que no dan una URL iCal: elige el barco y la plataforma de origen, sube el archivo .ics o pega su contenido y pulsa «Importar calendario». Se bloquean las franjas ocupadas igual que con una URL sincronizada y verás cuántos eventos se importaron, cuántas franjas quedaron bloqueadas y cuántos se omitieron.",
      "For platforms that do not expose an iCal URL: pick the boat and the source platform, upload the .ics file or paste its content and press «Import calendar». Occupied slots are blocked exactly like a synced URL and you will see how many events were imported, how many slots were blocked and how many were skipped.",
    ),
    paso(
      "embed-disponibilidad",
      "Widget de disponibilidad para tu web",
      "Availability widget for your website",
      "Genera el código iframe del widget público /embed/disponibilidad: elige un barco o «Toda la flota», el idioma (castellano o inglés) y los días visibles (7, 14, 21 o 30), copia el código y pégalo en la web de tu agencia. Si eres agencia VIP, el widget es white-label (tu logo y color) y solo muestra los barcos con acuerdo firmado por ambas partes; es de solo lectura —Libre, En proceso, Ocupado y No disponible, nunca datos de clientes— y solo se sirve a empresas con nivel de agente VIP.",
      "Generates the iframe snippet for the public /embed/disponibilidad widget: choose a single boat or «Whole fleet», the language (Spanish or English) and how many days to show (7, 14, 21 or 30), copy the code and paste it into your agency website. If you are a VIP agency, the widget is white-label (your logo and colour) and only shows boats with an agreement signed by both parties; it is read-only —Free, In progress, Busy and Unavailable, never customer data— and it is only served to companies with VIP agent level.",
    ),
  ],
  "/dashboard/mecanico": [
    paso(
      "cabecera-seccion",
      "Vista de mecánico",
      "Mechanic view",
      "Pantalla de taller: solo el mecánico (puesto «mecanico») y el armador ven las incidencias de flota, el estado de cada barco y su historial mecánico. Los cambios de estado y los cierres de incidencia quedan sellados con fecha y autor.",
      "Workshop screen: only the mechanic («mecanico» position) and the owner see fleet incidents, each boat's status and its mechanical history. Status changes and incident closures are stamped with date and author.",
    ),
    paso(
      "mecanico-flota",
      "Estado de la flota",
      "Fleet status",
      "Cada barco con su estado operativo: operativo, en mantenimiento o fuera de servicio. El estado se refleja al instante en la disponibilidad pública y en el widget embebible; «fuera de servicio» bloquea todas sus franjas.",
      "Each boat with its operational status: operational, under maintenance or out of service. The status shows immediately in public availability and in the embeddable widget; «out of service» blocks all its slots.",
    ),
    paso(
      "mecanico-nueva-incidencia",
      "Registrar una incidencia",
      "Log an incident",
      "Abre una incidencia sobre un barco con título, descripción y gravedad. Al crearla, el barco pasa a «en mantenimiento» y queda anotada en su historial mecánico para no perder el rastro de qué se detectó y cuándo.",
      "Open an incident on a boat with title, description and severity. Creating it moves the boat to «under maintenance» and records it in its mechanical history so nothing is lost about what was found and when.",
    ),
    paso(
      "mecanico-incidencias",
      "Incidencias abiertas",
      "Open incidents",
      "Listado de incidencias sin cerrar con su barco, gravedad y fecha. Desde aquí se abre el cierre de cada una; el contador te dice de un vistazo cuántas quedan pendientes en el taller.",
      "List of open incidents with their boat, severity and date. From here you open each closure; the counter tells you at a glance how many are still pending in the workshop.",
    ),
    paso(
      "mecanico-cerrar-incidencia",
      "Cerrar una incidencia",
      "Close an incident",
      "Al cerrar anotas la solución aplicada y el estado final del barco (operativo, en mantenimiento o fuera de servicio). El cierre se guarda en el historial mecánico con la fecha y devuelve el barco a la disponibilidad si lo dejas operativo.",
      "When closing you note the fix applied and the boat's final status (operational, under maintenance or out of service). The closure is stored in the mechanical history with its date and returns the boat to availability if you leave it operational.",
    ),
    paso(
      "mecanico-historial",
      "Historial mecánico",
      "Mechanical history",
      "Cronología por barco de todo lo que ha pasado por el taller (incidencias y cierres, con quién y cuándo). Sirve para justificar reparaciones al armador y para revisar la salud de la flota antes de temporada.",
      "Per-boat timeline of everything that went through the workshop (incidents and closures, with who and when). Use it to justify repairs to the owner and to review fleet health before the season.",
    ),
  ],
  "/dashboard/trabajadores": [
    paso(
      "cabecera-seccion",
      "Equipo de la empresa activa",
      "Active company team",
      "Puestos, documentación con caducidad, días libres e historial de salidas de cada trabajador de la empresa activa. El botón de la cabecera reabre esta guía.",
      "Roles, expiring documentation, days off and departure history for each worker in the active company. The header button reopens this guide.",
    ),
    paso(
      "alta-colaborador",
      "Dar de alta un colaborador",
      "Add a collaborator",
      "Crea el acceso (usuario + membresía con puesto) de un capitán, marinero, comercial o coordinador sin tocar SQL. Si el email ya existe, solo se añade la membresía a tu empresa.",
      "Creates the login (user + membership with role) of a captain, sailor, salesperson or coordinator with no SQL. If the email already exists, only the membership is added to your company.",
    ),
    paso(
      "documentos-trabajador",
      "Documentación y caducidades",
      "Documentation & expiries",
      "Registra o renueva titulación náutica, certificado médico y seguro con su fecha de caducidad. La ficha avisa en ámbar a 30 días y en rojo a 7 días (o caducado).",
      "Register or renew nautical licence, medical certificate and insurance with their expiry date. The card warns in amber at 30 days and in red at 7 days (or expired).",
    ),
    paso(
      "dias-libres-trabajador",
      "Días libres",
      "Days off",
      "Asigna periodos de descanso: ese trabajador no se puede asignar a una salida en esas fechas. Puedes borrar un periodo desde su ficha.",
      "Assign rest periods: that worker cannot be assigned to a departure on those dates. You can delete a period from their card.",
    ),
    paso(
      "historial-trabajador",
      "Historial de salidas (Bloque C)",
      "Departure history (Block C)",
      "El contador de la ficha resume sus salidas; al desplegar ves fecha, barco, rol a bordo (capitán, marinero, azafata…) y estado de cada reserva, combinando el capitán asignado y la tripulación por salida. Si eres Marc o admin, además verás los pagos registrados a esa persona.",
      "The card counter summarises their departures; expanding it shows date, boat, role aboard (captain, sailor, stewardess…) and status of each reservation, combining the assigned captain and the per-departure crew. If you are Marc or admin, you will also see the payments recorded for that person.",
    ),
  ],
  "/dashboard/config": [
    paso(
      "cabecera-seccion",
      "Configuración",
      "Settings",
      "Tu centro de control: perfil, cobros, políticas y diseño público. El botón de la cabecera reabre esta guía; cada bloque se guarda al momento o con su botón propio.",
      "Your control centre: profile, collections, policies and public design. The header button reopens this guide; each block saves instantly or with its own button.",
    ),
    paso(
      "perfil-foto-idioma",
      "Foto e idioma persistente ES/EN",
      "Photo & persistent ES/EN language",
      "«Mi Perfil y Foto» guarda tu foto profesional (se ve en la cabecera y el sidebar) y el idioma del panel. El idioma se persiste en tu perfil y te sigue en todos los dispositivos y sesiones.",
      "«My Profile & Photo» saves your professional photo (shown in the header and sidebar) and the panel language. Language is stored on your profile and follows you across all devices and sessions.",
    ),
    paso(
      "tema-panel",
      "Tema y paleta del panel",
      "Panel theme & palette",
      "Elige la paleta/estilo del panel de tu empresa: se aplica al instante y queda guardada en la configuración de la empresa activa para todos sus miembros.",
      "Choose your company panel palette/style: it applies instantly and is stored in the active company's settings for all its members.",
    ),
    paso(
      "contacto-config",
      "WhatsApp y correo comercial",
      "WhatsApp & business email",
      "El número comercial alimenta el botón «WhatsApp Directo» de la propuesta y la plantilla de bienvenida del lead. Aquí conectas Meta WhatsApp Cloud y Resend por empresa (claves cifradas en servidor): si no las pegas, se usan las globales de plataforma.",
      "The business number powers the «Direct WhatsApp» button on proposals and the lead welcome template. Here you connect Meta WhatsApp Cloud and Resend per company (keys encrypted server-side): if you leave them blank, the platform globals are used.",
    ),
    paso(
      "stripe-config",
      "Cobros: Stripe, WhatsApp/Meta y Resend",
      "Collections: Stripe, WhatsApp/Meta & Resend",
      "Conecta Stripe Express para cobrar reservas (los cargos caen directos en cada cuenta Connect). THE TRIBE 0036: el armador siempre ve este bloque; la agencia pura solo lo ve si el admin exige su Stripe —si no, el onboarding se oculta y el cobro va 100% al armador—. El contacto comercial guarda tu WhatsApp Directo y la API Meta WhatsApp Cloud; los emails salen por Resend con tu branding si está configurado.",
      "Connect Stripe Express to collect reservations (charges land directly on each Connect account). THE TRIBE 0036: owners always see this block; a pure agency only sees it when the admin requires its Stripe —otherwise onboarding is hidden and the charge goes 100% to the owner—. Business contact stores your WhatsApp Direct and the Meta WhatsApp Cloud API; emails go out via Resend with your branding when configured.",
    ),
    paso(
      "diseno-captacion",
      "Diseño de captación y propuesta",
      "Capture & proposal design",
      "Personaliza imagen y vídeo de tu página pública de captación y de la propuesta del cliente: es lo primero que ve quien llega desde Instagram, tu web o un referido.",
      "Customise the image and video of your public capture page and the client proposal: it is the first thing anyone arriving from Instagram, your website or a referral sees.",
    ),
    paso(
      "enganche-config",
      "Porcentaje de enganche y políticas",
      "Deposit percentage & policies",
      "Como armador defines el % de depósito (enganche) y los minutos de TBC en «Condiciones de Reserva y Enganche»; la política de cancelación (tramos días→%) y las franjas por puerto se editan en sus bloques. Nada de importes fijos en código.",
      "As an owner you set the deposit % (down payment) and TBC minutes in «Booking Conditions & Deposit»; the cancellation policy (day ranges→%) and per-port time slots are edited in their blocks. No hard-coded amounts anywhere.",
    ),
    paso(
      "config-armador",
      "Contrato a nombre del capitán (0038)",
      "Captain-named contract (0038)",
      "En «Condiciones de Reserva y Enganche» edita el texto del contrato electrónico que el cliente firma a nombre del capitán en su portal (titular, documento, acompañantes y firma). Sin la firma no se genera el QR de embarque en portal, emails ni Reservas; el texto queda guardado como foto fija junto a la firma. Si lo dejas vacío se conserva la plantilla vigente.",
      "In «Booking Conditions & Deposit» edit the electronic contract text the client signs in the captain's name in their portal (holder, document, companions and signature). Without signing, no boarding QR is generated in the portal, emails or Reservations; the text is stored as a fixed snapshot with the signature. Leave it empty to keep the current template.",
      '[data-seccion-tour="config-armador"]',
    ),
    paso(
      "mis-franjas",
      "Mis franjas de salida",
      "My departure slots",
      "Aquí defines tus franjas propias por empresa (nombre, puerto, hora de inicio y fin). Mientras no añadas ninguna verás el aviso de que el horario vigente es el del tramo de temporada 2027, que es el que usan propuestas, calendario y reservas. En cuanto creas una franja propia, tu horario tiene prioridad sobre el tramo.",
      "Here you define your company's own slots (name, port, start and end time). Until you add one, you will see a notice that the active schedule is the 2027 season block, which is what proposals, calendar and bookings use. As soon as you create your own slot, your schedule takes precedence over the block.",
      '[data-seccion-tour="mis-franjas"]',
    ),
    paso(
      "config-horarios-temporada",
      "Horarios por tramos de temporada (2027)",
      "Seasonal time-block schedules (2027)",
      "Solo el admin de plataforma ve este editor: cada tramo cubre un rango de fechas (por ejemplo 16 may → 10 ago) y agrupa sus franjas en media jornada (half) y jornada completa (full), con notas como «sunset» o «varía». Puedes crear, editar y borrar tramos y franjas, y elegir la temporada con el selector numérico; la 2027 viene precargada con 5 tramos. Estas franjas son el horario de respaldo que se ofrece al reservar cuando el barco aún no tiene franjas propias cargadas.",
      "Only the platform admin sees this editor: each block covers a date range (e.g. 16 May → 10 Aug) and groups its slots into half-day (half) and full-day (full), with notes such as «sunset» or «varies». You can create, edit and delete blocks and slots, and pick the season with the numeric selector; 2027 ships preloaded with 5 blocks. These slots are the fallback schedule offered when booking if the boat has no slots of its own yet.",
      '[data-seccion-tour="config-horarios-temporada"]',
    ),
  ],
  "/dashboard/extras": [
    paso(
      "cabecera-seccion",
      "Catálogo de extras",
      "Extras catalogue",
      "Aquí publicas y gestionas los servicios extra de tu empresa: se suman a la reserva del cliente. El botón «Tutorial de esta sección» de la cabecera reabre esta guía cuando la necesites.",
      "Here you publish and manage your company's extra services: they are added to the client's booking. The «Section guide» button in the header reopens this guide whenever you need it.",
    ),
    paso(
      "mis-extras",
      "Mis extras y catálogo global",
      "My extras & global catalogue",
      "Tus extras aparecen con estado activo/inactivo y precio; el catálogo global de la plataforma es de solo lectura. La comisión de plataforma por extra se lee de los Parámetros globales del admin, nunca está fija en el código.",
      "Your extras appear with active/inactive status and price; the platform's global catalogue is read-only. The platform extra commission is read from the admin's Global parameters, never hard-coded.",
    ),
    paso(
      "extra-gratuito",
      "Extra gratuito · incluido (0036)",
      "Free extra · included (0036)",
      "Al crear o editar un extra, marca «Extra gratuito · incluido de serie (0 €)»: el precio queda en 0 € y la tarjeta muestra «Incluido · 0 €». Después, en Flota → Editar barco, elige por barco qué gratuitos van incluidos de serie; salen sin coste en la propuesta del cliente y la tripulación asignada los verifica en la checklist del día anterior.",
      "When creating or editing an extra, tick «Free extra · included as standard (0 €)»: the price becomes 0 € and the card shows «Included · 0 €». Then, in Fleet → Edit boat, choose per boat which free extras are included as standard; they appear at no cost on the client proposal and assigned crew verify them on the day-before checklist.",
      '[data-seccion-tour="nuevo-extra"]',
    ),
  ],
  "/dashboard/admin": [
    paso(
      "cabecera-seccion",
      "Panel Admin de plataforma",
      "Platform Admin panel",
      "Solo administradores de plataforma. Aquí das de alta empresas y usuarios, fijas acuerdos y parámetros globales sin tocar SQL, y vigilas automatizaciones y auditoría.",
      "Platform administrators only. Here you create companies and users, set agreements and global parameters without touching SQL, and watch automations and audit.",
    ),
    paso(
      "pestanas-admin",
      "Pestañas del panel",
      "Panel tabs",
      "Empresas, Usuarios y accesos, Parámetros y acuerdos, Automatizaciones ARM y Auditoría. Cada pestaña es un flujo completo: empieza siempre por crear la empresa.",
      "Companies, Users & access, Parameters & agreements, ARM Automations and Audit. Each tab is a complete flow: always start by creating the company.",
    ),
    paso(
      "empresas-admin",
      "Alta de empresas y usuarios",
      "Create companies & users",
      "El alta de empresa guarda nombre, tipos (agencia/armador/proveedor), datos fiscales y branding, y crea su política de cancelación (y su config de armador si aplica). «Usuario y membresía» crea el acceso en Auth y lo vincula con puesto y permisos; si el email ya existe, reutiliza el usuario.",
      "Company creation stores name, types (agency/owner/provider), tax data and branding, and creates its cancellation policy (plus owner config when applicable). «User & membership» creates the Auth login and links it with role and permissions; existing emails reuse the user.",
      '[data-tour-tab="admin-empresas"]',
    ),
    paso(
      "acuerdos-admin",
      "Acuerdos y tasa fija/porcentual",
      "Agreements & fixed/percentage fee",
      "«Acuerdo armador ↔ agencia» fija % y base comisionable (solo barco o todo incluido) y acceso a la flota. En Parámetros globales eliges la tasa de reserva fija (€) o porcentual (%) y quién asume Stripe: se lee en cada cobro, nunca está fijo en el código.",
      "«Owner ↔ agency agreement» sets % and commissionable base (boat only or all-inclusive) and fleet access. In Global parameters you choose the fixed (€) or percentage (%) booking fee and who bears Stripe: it is read on every charge, never hard-coded.",
      '[data-tour-tab="admin-parametros"]',
    ),
    paso(
      "exigir-stripe-agencia",
      "Cobro 100% al armador (0036)",
      "100% charge to the owner (0036)",
      "En Parámetros globales, «Exigir Stripe de agencia» decide si la agencia cobra su parte en su propia cuenta Connect. Desactivado (actual): el 100% del cobro —barco, tarifa de agencia y extras— va al armador, y el onboarding Stripe de la agencia pura se oculta en Configuración; con las tasas a 0 € no hay comisión de plataforma.",
      "In Global parameters, «Require agency Stripe» decides whether the agency collects its share into its own Connect account. Off (current): 100% of the charge —boat, agency fee and extras— goes to the owner, and pure-agency Stripe onboarding is hidden in Settings; with fees at 0 € there is no platform commission.",
      '[data-tour-tab="admin-parametros"]',
    ),
    paso(
      "config-cobro-directo",
      "Cobro directo en la cuenta maestra (0043)",
      "Direct charge on the master account (0043)",
      "En Parámetros globales, «Cobro directo en cuenta maestra» cambia el modo de cobro de toda la plataforma: activado, los cargos con tarjeta van a la cuenta Stripe de la plataforma (sin Stripe Connect), el onboarding Connect desaparece de Configuración para todas las empresas y los cobros se concilian igual por el webhook. Desactivado, se mantiene el flujo Connect por empresa. Además, el cron de Supabase (canales-sincronizar-cada-5m) llama a /api/canales/sincronizar cada 5 minutos para refrescar los .ics sin depender de un cron externo.",
      "In Global parameters, «Direct charge on master account» switches collection for the whole platform: when on, card charges go to the platform Stripe account (no Stripe Connect), Connect onboarding disappears from Settings for every company and payments still reconcile through the webhook. When off, the per-company Connect flow stays. Additionally, the Supabase cron (canales-sincronizar-cada-5m) calls /api/canales/sincronizar every 5 minutes to refresh .ics feeds without an external cron.",
      '[data-seccion-tour="config-cobro-directo"]',
    ),
    paso(
      "nivel-agente-admin",
      "Nivel de agente THE TRIBE (VIP / simple)",
      "THE TRIBE agent level (VIP / simple)",
      "En la lista de empresas, cada agencia muestra su nivel: VIP (Joel / IMA Club) tiene acceso completo a captación white-label, tema del panel y credenciales; simple es el agente externo que crea Marc y solo ve el menú esencial (Inicio, Leads, Propuestas, Clientes, Reservas, Configuración). El selector cambia el nivel al instante. Al dar de alta una empresa agencia también eliges su nivel inicial.",
      "In the company list, each agency shows its level: VIP (Joel / IMA Club) has full access to white-label capture, panel theme and credentials; simple is the external agent created by Marc and only sees the essential menu (Home, Leads, Proposals, Clients, Reservations, Settings). The selector changes the level instantly. When creating an agency company you also pick its starting level.",
      '[data-seccion-tour="nivel-agente-admin"]',
    ),
    paso(
      "legal-admin",
      "Identidad fiscal y textos legales",
      "Tax identity & legal texts",
      "En Parámetros y acuerdos, el bloque «Identidad fiscal y textos legales (LSSI / RGPD)» guarda razón social, NIF/CIF, domicilio, email legal y textos adicionales de Aviso legal, Privacidad, Cookies y Condiciones. Se publican en /legal/* sin desplegar código; lo que dejes vacío conserva el texto base.",
      "In Parameters & agreements, the «Tax identity & legal texts (LSSI / GDPR)» block stores company name, tax ID, address, legal email and extra Legal notice, Privacy, Cookies and Terms texts. They are published at /legal/* with no deploy; empty fields keep the base text.",
      '[data-tour-tab="admin-parametros"]',
    ),
    paso(
      "depositos-broker-admin",
      "Depósitos de broker (0044)",
      "Broker deposits (0044)",
      "La pestaña «Depósitos broker» reúne las transferencias que declaran las agencias. En cada fila puedes ajustar el saldo recalculado y, si la rechazas, el motivo: «Aprobar» marca el depósito como verificado y suma el importe al saldo de la reserva; «Rechazar» lo deja con su motivo visible para la agencia.",
      "The «Depósitos broker» tab gathers the transfers declared by agencies. On each row you can adjust the recalculated balance and, if rejecting, the reason: «Aprobar» marks the deposit as verified and adds the amount to the booking balance; «Rechazar» leaves it with its reason visible to the agency.",
      '[data-tour-tab="admin-depositos"]',
    ),
    paso(
      "automatizaciones-admin",
      "Logs de automatizaciones ARM",
      "ARM automation logs",
      "La pestaña Automatizaciones muestra las 4 rutinas ARM (salidas sin capitán, TBC por expirar, emails 24 h, documentación) y sus últimos eventos ejecutados con destinatario y estado: es tu prueba de que los cron corren sin abrir la app.",
      "The Automations tab shows the 4 ARM routines (departures without captain, expiring TBC, 24h emails, documentation) and their latest executed events with recipient and status: proof the crons run without opening the app.",
      '[data-tour-tab="admin-automatizaciones"]',
    ),
    paso(
      "auditoria-admin",
      "Visor de auditoría",
      "Audit viewer",
      "Auditoría filtra los registros por tabla, operación y usuario, y cada registro se expande con la comparativa campo a campo (antes/ahora) y el JSON completo. Úsalo para responder «¿quién cambió esto y cuándo?» sin SQL.",
      "Audit filters records by table, operation and user, and each record expands with the field-by-field diff (before/after) plus the full JSON. Use it to answer «who changed this and when?» without SQL.",
      '[data-tour-tab="admin-auditoria"]',
    ),
  ],
  "/dashboard/boats/ficha-vip": [
    paso(
      "ficha-vip-hoja",
      "Ficha A4 white-label (agente VIP)",
      "A4 white-label fact sheet (VIP agent)",
      "Esta hoja vertical es la ficha del barco pintada solo con tu logo, tu color y tu contacto comercial, sin marca de la plataforma. La galería de arriba muestra hasta 9 fotos: tu selección VIP si la has guardado o, si no, las fotos base del armador. «Imprimir / Guardar PDF» abre el diálogo del navegador para guardarla como PDF.",
      "This portrait sheet is the boat fact sheet branded only with your logo, your colour and your commercial contact details, with no platform branding. The gallery above shows up to 9 photos: your VIP selection when saved or, otherwise, the owner's base photos. «Print / Save PDF» opens the browser dialog to save it as PDF.",
    ),
    paso(
      "ficha-vip-tutorial",
      "Repetir esta guía",
      "Replay this guide",
      "La ficha no tiene cabecera de sección, así que este botón reabre el tutorial cuando lo necesites. Mientras dura el recorrido el resto de la pantalla queda bloqueado para que sigas cada paso sin perderte.",
      "The fact sheet has no section header, so this button reopens the guide whenever you need it. While the tour runs the rest of the screen stays locked so you can follow each step without getting lost.",
    ),
    paso(
      "fotos-vip",
      "Galería propia del agente VIP (0046)",
      "VIP agent's own gallery (0046)",
      "Este panel guarda tus fotos particulares de este barco y el orden en que quieres mostrarlas. Son tuyas: la galería base del armador (la de la pestaña Flota) no se toca. Lo que guardes aquí sale en la ficha A4 y en el portal del cliente para tus propuestas, y si lo dejas vacío se usan las fotos base.",
      "This panel stores your own photos of this boat and the order you want them shown in. They are yours: the owner's base gallery (the one in the Fleet tab) is never touched. Whatever you save here appears on the A4 sheet and in the client portal for your proposals, and if you leave it empty the base photos are used.",
    ),
    paso(
      "fotos-vip-toggle",
      "Abrir «Personalizar fotos»",
      "Open «Personalize photos»",
      "El botón despliega el panel de trabajo. El contador que aparece a su lado indica cuántas fotos tiene ahora tu selección VIP; en cero significa que la ficha y el portal van con las fotos base del armador.",
      "The button unfolds the working panel. The counter next to it shows how many photos your VIP selection holds right now; at zero the sheet and the portal run on the owner's base photos.",
    ),
    paso(
      "fotos-vip-subir",
      "Subir tus propias fotos",
      "Upload your own photos",
      "«Subir mis fotos» acepta JPG, PNG, WEBP o AVIF hasta 25 MB por archivo y hasta 40 fotos propias por barco; cada archivo se valida por su contenido real, no solo por la extensión. Se guardan en el almacén del barco bajo tu usuario y solo tú (o un administrador) puedes verlas o borrarlas. «Usar fotos base del armador» vacía tu selección sin borrar tus fotos.",
      "«Subir mis fotos» accepts JPG, PNG, WEBP or AVIF up to 25 MB per file and up to 40 own photos per boat; every file is validated by its real content, not just its extension. They are stored in the boat storage under your user and only you (or an administrator) can see or delete them. «Usar fotos base del armador» clears your selection without deleting your photos.",
      '[data-seccion-tour="fotos-vip-toggle"]',
    ),
    paso(
      "fotos-vip-seleccion",
      "Tu selección y su orden",
      "Your selection and its order",
      "Esta rejilla es la galería tal como la verán la ficha A4 (las 9 primeras) y el portal del cliente (todas). Cada foto trae flechas para subirla o bajarla de puesto, «Quitar» para sacarla de la selección y papelera para borrar tu foto propia; debajo puedes «Incluir» fotos base del armador o tus propias fotos sin incluir. Si la selección está vacía verás un aviso: incluye cualquier foto para crearla.",
      "This grid is the gallery exactly as the A4 sheet (first 9) and the client portal (all of them) will show it. Each photo carries arrows to move it up or down, «Quitar» to take it out of the selection and a bin to delete your own photo; below you can «Incluir» the owner's base photos or your own photos not yet included. If the selection is empty you will see a notice: include any photo to create it.",
    ),
  ],
};

/**
 * Rutas con segmento dinámico que tienen guía propia: no coinciden por prefijo
 * con su sección madre, así que se resuelven antes del emparejamiento normal.
 * `/dashboard/boats/<barcoId>/ficha-vip` (ficha white-label VIP, 0046).
 */
const RUTAS_CON_GUIA_PROPIA: Array<{ prefijo: string; sufijo: string; clave: string }> = [
  {
    prefijo: "/dashboard/boats/",
    sufijo: "/ficha-vip",
    clave: "/dashboard/boats/ficha-vip",
  },
];

/** Ruta normalizada de la guía para un `pathname` (coincidencia exacta o prefijo). */
export function rutaTutorialDe(pathname: string | null | undefined): string | null {
  if (!pathname) return null;
  if (GUIAS_SECCION[pathname]) return pathname;
  const propia = RUTAS_CON_GUIA_PROPIA.find(
    (regla) => pathname.startsWith(regla.prefijo) && pathname.endsWith(regla.sufijo),
  );
  if (propia) return propia.clave;
  const rutas = Object.keys(GUIAS_SECCION).filter((ruta) => ruta !== "/dashboard");
  const coincidencia = rutas
    .filter((ruta) => pathname.startsWith(`${ruta}/`))
    .sort((a, b) => b.length - a.length)[0];
  return coincidencia ?? null;
}

/** Pasos bilingües de una ruta ya normalizada (o de su ruta base). */
export function pasosDeSeccion(pathname: string | null | undefined): PasoSeccion[] {
  const ruta = rutaTutorialDe(pathname);
  return ruta ? GUIAS_SECCION[ruta] : [];
}







