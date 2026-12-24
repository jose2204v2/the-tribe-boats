import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { obtenerContextoSesionLectura } from "@/utils/sesion-servidor";
import { puedeVerFichaVip, tieneTipo, type ContextoSesion } from "@/utils/sesion";
import { createAdminClient } from "@/utils/supabase-admin";
import { leerUuidDeRuta } from "@/utils/validacion";
import BotonImprimirFicha from "./BotonImprimirFicha";
import BotonTutorialFicha from "./BotonTutorialFicha";
import PanelFotosVip from "./PanelFotosVip";

/**
 * Ficha PDF white-label exclusiva del agente VIP (Brief v1.0, opción b).
 *
 * - Ruta imprimible en A4 vertical: `@media print` oculta el resto del shell y
 *   el botón «Imprimir / Guardar PDF» (`window.print()`), sin dependencias de
 *   PDF nuevas.
 * - Acceso estricto en servidor: solo empresas `agencia` con
 *   `nivel_agente = 'vip'` (Joel / IMA Club) y el `admin` como vista previa;
 *   quedan fuera el agente simple y toda la tripulación (`puedeVerFichaVip`).
 * - White-label de verdad: se pinta el logo, el color y los datos de contacto
 *   comercial del agente VIP, y **nunca** la marca ni los datos de THE TRIBE
 *   (el contrato legal sigue siendo de la plataforma).
 * - Solo lectura con service role y después de validar permisos y UUID.
 */

type AgenciaVip = {
  id: string;
  nombre: string;
  brand_logo_url: string | null;
  brand_color: string | null;
  cliente_contacto_nombre: string | null;
  cliente_contacto_email: string | null;
  cliente_contacto_telefono: string | null;
  whatsapp_comercial: string | null;
};

const COLOR_POR_DEFECTO = "#0F172A";

/** Solo hex válidos: el color llega de `empresas.brand_color` (editable). */
function colorSeguro(valor: string | null | undefined): string {
  const color = (valor ?? "").trim();
  return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(color) ? color : COLOR_POR_DEFECTO;
}

/** White-label: nunca se pinta la marca de la plataforma en la ficha comercial. */
function marcaVisible(nombre: string | null | undefined): string | null {
  const texto = (nombre ?? "").trim();
  if (!texto || /the\s*tribe/i.test(texto)) return null;
  return texto;
}

/** Traducción legible de `barcos.modalidad_tarifa` (0031). */
function modalidadLegible(modalidad: string): { etiqueta: string; detalle: string } | null {
  if (modalidad === "todo_incluido") {
    return {
      etiqueta: "Todo incluido",
      detalle: "Barco, capitán, combustible e IVA incluidos en la tarifa.",
    };
  }
  if (modalidad === "solo_barco") {
    return {
      etiqueta: "Solo barco",
      detalle: "Combustible, capitán (si aplica) e IVA al 21 % se pagan aparte.",
    };
  }
  return null;
}

/**
 * Agencia VIP cuyo branding se pinta: la empresa activa si es agencia VIP; en
 * la vista previa del admin sin agencia VIP activa, la primera agencia VIP.
 */
async function cargarAgenciaVip(
  admin: ReturnType<typeof createAdminClient>,
  contexto: ContextoSesion
): Promise<AgenciaVip | null> {
  const activa = contexto.empresaActiva;
  if (activa && tieneTipo(activa, "agencia") && activa.nivelAgente === "vip") {
    const { data } = await admin
      .from("empresas")
      .select(
        "id, nombre, brand_logo_url, brand_color, cliente_contacto_nombre, cliente_contacto_email, cliente_contacto_telefono, whatsapp_comercial"
      )
      .eq("id", activa.empresaId)
      .maybeSingle();
    return data ?? null;
  }

  const { data } = await admin
    .from("empresas")
    .select(
      "id, nombre, brand_logo_url, brand_color, cliente_contacto_nombre, cliente_contacto_email, cliente_contacto_telefono, whatsapp_comercial"
    )
    .eq("nivel_agente", "vip")
    .contains("tipos", ["agencia"])
    .order("nombre", { ascending: true })
    .limit(1)
    .maybeSingle();
  return data ?? null;
}

export default async function FichaVipPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const contexto = await obtenerContextoSesionLectura();
  if (!contexto) redirect("/login");
  if (!puedeVerFichaVip(contexto)) redirect("/dashboard");

  const barcoId = leerUuidDeRuta(id);
  if (!barcoId) notFound();

  const admin = createAdminClient();

  const { data: barco } = await admin
    .from("barcos")
    .select("id, nombre, descripcion, capacidad, imagenes, modalidad_tarifa")
    .eq("id", barcoId)
    .maybeSingle();

  if (!barco) notFound();

  const [{ data: filasIncluidos }, agencia] = await Promise.all([
    admin
      .from("barco_incluidos")
      .select("extras (name)")
      .eq("barco_id", barcoId)
      .order("created_at", { ascending: true }),
    cargarAgenciaVip(admin, contexto),
  ]);

  const incluidos = (filasIncluidos ?? []).flatMap((fila) => {
    const extra = fila.extras as { name?: string } | null;
    const nombre = extra?.name?.trim();
    return nombre ? [nombre] : [];
  });

  // Galería VIP propia (0046): si el agente VIP ha guardado una selección, se
  // pinta esa (propias + base en el orden elegido); si está vacía, las fotos
  // base del armador tal cual. `barcos.imagenes` nunca se modifica.
  const { data: mediaVip } = agencia
    ? await admin
        .from("agencia_barco_media")
        .select("fotos_propias, seleccion_ordenada")
        .eq("agencia_id", agencia.id)
        .eq("barco_id", barcoId)
        .maybeSingle()
    : { data: null };

  const fotosBase = (barco.imagenes ?? []).filter(
    (url): url is string => typeof url === "string" && url.trim() !== ""
  );
  const fotosPropias = (mediaVip?.fotos_propias ?? []).filter(
    (url): url is string => typeof url === "string" && url.trim() !== ""
  );
  const seleccionVip = (mediaVip?.seleccion_ordenada ?? []).filter(
    (url): url is string => typeof url === "string" && url.trim() !== ""
  );
  const fotos = (seleccionVip.length > 0 ? seleccionVip : fotosBase).slice(0, 9);

  const color = colorSeguro(agencia?.brand_color);
  const marca = marcaVisible(agencia?.nombre);
  const modalidad = modalidadLegible(barco.modalidad_tarifa);

  const contactoNombre = agencia?.cliente_contacto_nombre?.trim() || null;
  const contactoEmail = agencia?.cliente_contacto_email?.trim() || null;
  const contactoTelefono = agencia?.cliente_contacto_telefono?.trim() || null;
  const contactoWhatsapp = agencia?.whatsapp_comercial?.trim() || null;
  const whatsappUrl = contactoWhatsapp
    ? `https://wa.me/${contactoWhatsapp.replace(/[^\d]/g, "")}`
    : null;
  const hayContacto = Boolean(
    contactoNombre || contactoEmail || contactoTelefono || contactoWhatsapp
  );

  return (
    <div className="min-h-full bg-slate-100 py-6 print:bg-white print:py-0">
      {/* Reglas de impresión: A4 vertical, sin sombras ni bordes de pantalla. */}
      <style>{`
        @page { size: A4 portrait; margin: 12mm; }
        @media print {
          html, body, main, .lux-legacy { background: #ffffff !important; }
          .ficha-vip-hoja { box-shadow: none !important; border: 0 !important; max-width: none !important; }
          .ficha-vip-fotos { grid-template-columns: repeat(3, minmax(0, 1fr)) !important; }
          .ficha-vip-foto { height: 42mm !important; }
          .ficha-vip-bloque { break-inside: avoid; page-break-inside: avoid; }
        }
      `}</style>

      {/* Barra de acciones: no se imprime. */}
      <div className="ficha-vip-no-imprimir mx-auto mb-4 flex w-full max-w-[210mm] flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/dashboard/proposals"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition-colors hover:text-slate-900"
        >
          <ArrowLeft size={14} /> Volver a Propuestas
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-[11px] text-slate-500">
            Formato A4 vertical · en el diálogo elige «Guardar como PDF».
          </p>
          <BotonTutorialFicha />
          <BotonImprimirFicha />
        </div>
      </div>

      <article
        data-seccion-tour="ficha-vip-hoja"
        className="ficha-vip-hoja mx-auto w-full max-w-[210mm] border border-slate-200 bg-white p-8 text-slate-900 shadow-xl print:max-w-none print:p-0 print:shadow-none"
      >
        <header className="ficha-vip-bloque flex flex-wrap items-start justify-between gap-4 border-b-2 pb-4" style={{ borderColor: color }}>
          <div className="min-w-0">
            {agencia?.brand_logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={agencia.brand_logo_url}
                alt={marca ?? "Logo del agente"}
                className="h-12 w-auto max-w-[170px] object-contain"
              />
            ) : marca ? (
              <p className="font-display text-xl font-semibold leading-none" style={{ color }}>
                {marca}
              </p>
            ) : null}
            <p className="mt-2 text-[10px] font-semibold uppercase tracking-[0.22em]" style={{ color }}>
              Ficha privada de embarcación
            </p>
          </div>
          <div className="min-w-0 text-right">
            <h1 className="font-display text-3xl font-semibold leading-tight text-slate-900">{barco.nombre}</h1>
            <p className="mt-1 text-xs font-medium text-slate-500">
              Hasta {barco.capacidad} persona{barco.capacidad === 1 ? "" : "s"}
            </p>
          </div>
        </header>

        {barco.descripcion?.trim() ? (
          <section className="ficha-vip-bloque mt-5">
            <h2 className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">
              La embarcación
            </h2>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
              {barco.descripcion.trim()}
            </p>
          </section>
        ) : null}

        <section className="ficha-vip-bloque mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-slate-200 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">Capacidad</p>
            <p className="mt-1 font-display text-lg font-semibold text-slate-900">
              {barco.capacidad} pax
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">Tarifa</p>
            {modalidad ? (
              <>
                <p className="mt-1 font-display text-lg font-semibold" style={{ color }}>
                  {modalidad.etiqueta}
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-500">{modalidad.detalle}</p>
              </>
            ) : (
              <p className="mt-1 text-xs text-slate-500">Se confirma al reservar.</p>
            )}
          </div>
        </section>

        {incluidos.length > 0 ? (
          <section className="ficha-vip-bloque mt-5">
            <h2 className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">
              Incluido de serie
            </h2>
            <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm text-slate-700">
              {incluidos.map((nombre, indice) => (
                <li key={`${nombre}-${indice}`} className="flex items-start gap-2">
                  <span
                    aria-hidden="true"
                    className="mt-1.5 inline-block h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: color }}
                  />
                  <span>{nombre}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {fotos.length > 0 ? (
          <section className="ficha-vip-bloque mt-5">
            <h2 className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">Galería</h2>
            <div className="ficha-vip-fotos mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {fotos.map((url, indice) => (
                <div
                  key={`${url}-${indice}`}
                  className="ficha-vip-foto h-32 overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={url}
                    alt={`${barco.nombre} · foto ${indice + 1}`}
                    className="h-full w-full object-cover"
                  />
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {hayContacto ? (
          <footer className="ficha-vip-bloque mt-8 border-t-2 pt-4" style={{ borderColor: color }}>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">
              Tu asesor
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-700">
              {contactoNombre ? (
                <span className="font-semibold" style={{ color }}>
                  {contactoNombre}
                </span>
              ) : null}
              {contactoTelefono ? <span>{contactoTelefono}</span> : null}
              {contactoEmail ? <span>{contactoEmail}</span> : null}
              {whatsappUrl && contactoWhatsapp ? (
                <span>
                  WhatsApp{" "}
                  <a href={whatsappUrl} className="underline" style={{ color }}>
                    {contactoWhatsapp}
                  </a>
                </span>
              ) : null}
            </div>
          </footer>
        ) : null}
      </article>

      {/* Galería propia del agente VIP (0046): panel no imprimible. */}
      <PanelFotosVip
        barcoId={barco.id}
        nombreBarco={barco.nombre}
        fotosBase={fotosBase}
        fotosPropias={fotosPropias}
        seleccionOrdenada={seleccionVip}
      />
    </div>
  );
}
