"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createClient } from "@/utils/client";
import type { Database } from "@/utils/database.types";
import { toast } from "sonner";
import {
  CalendarDays,
  CalendarSync,
  Copy,
  KeyRound,
  Link2,
  LoaderCircle,
  Power,
  RefreshCw,
  Rss,
  Ship,
  Trash2,
  Webhook,
  X,
} from "lucide-react";
import { obtenerContextoSesion } from "@/app/actions/sesion";
import {
  alternarFeedIcal,
  crearApiKeyCanales,
  crearFeedIcal,
  eliminarFeedIcal,
  regenerarTokenIcalBarco,
  revocarApiKeyCanales,
  sincronizarCanalesIcal,
} from "@/app/actions/canales";
import { esAgenciaVip, puedeVerCanales, type ContextoSesion } from "@/utils/sesion";
import { acuerdoCubreBarco, acuerdoFirmado, type AcuerdoParaFirma } from "@/utils/acuerdos";
import PageHeaderNautico from "../components/PageHeaderNautico";
import { StaggerGrid, StaggerItem, InteractiveCard } from "../components/MotionPrimitives";
import ImportarIcsManual from "./ImportarIcsManual";
import SnippetEmbed from "./SnippetEmbed";

/**
 * Centro de Canales Externos (THE TRIBE Bloque E, 0039 + 0042).
 * Marc (empresa armadora activa) y el admin de plataforma gestionan API keys,
 * feeds iCal, webhook y sincronización. La agencia VIP (Joel / IMA Club) ve una
 * vista reducida: su API key de agencia y el widget white-label de su flota
 * autorizada (solo acuerdos firmados por ambas partes). Lo cierran la RLS, el
 * guard de ruta y las Server Actions.
 */
type ApiKey = Database["public"]["Tables"]["canales_api_keys"]["Row"];
type Barco = Database["public"]["Tables"]["barcos"]["Row"];
type FeedIcal = Database["public"]["Tables"]["canales_feeds_ical"]["Row"];
type ReservaExterna = Database["public"]["Tables"]["reservas_externas"]["Row"];

const PLATAFORMAS_FEED = ["Click&Boat", "Viator", "Otro"] as const;
type PlataformaFeed = (typeof PLATAFORMAS_FEED)[number];

function diaLegible(iso: string | null): string {
  if (!iso) return "—";
  const [anio, mes, dia] = iso.slice(0, 10).split("-");
  return dia && mes && anio ? `${dia}/${mes}/${anio}` : iso;
}

/** `ultimo_resumen` es jsonb: { eventos, bloqueos, cancelados, errores }. */
function resumenDeFeed(json: FeedIcal["ultimo_resumen"]): string {
  if (!json || typeof json !== "object" || Array.isArray(json)) return "";
  const r = json as Record<string, unknown>;
  const partes: string[] = [];
  if (typeof r.bloqueos === "number") partes.push(`${r.bloqueos} franjas`);
  if (typeof r.cancelados === "number" && r.cancelados > 0) partes.push(`${r.cancelados} liberadas`);
  if (typeof r.errores === "number" && r.errores > 0) partes.push(`${r.errores} errores`);
  return partes.length > 0 ? ` · ${partes.join(", ")}` : "";
}

function fechaLegible(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("es-ES", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export default function CanalesPage() {
  const supabase = useMemo(() => createClient(), []);
  const [contexto, setContexto] = useState<ContextoSesion | null>(null);
  const [autorizado, setAutorizado] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [apiKeys, setApiKeys] = useState<ApiKey[]>([]);
  const [barcos, setBarcos] = useState<Barco[]>([]);
  const [nombreKey, setNombreKey] = useState("");
  const [claveNueva, setClaveNueva] = useState<string | null>(null);
  const [procesando, setProcesando] = useState<string | null>(null);
  const [feeds, setFeeds] = useState<FeedIcal[]>([]);
  const [reservasExternas, setReservasExternas] = useState<ReservaExterna[]>([]);
  const [feedBarcoId, setFeedBarcoId] = useState("");
  const [feedNombre, setFeedNombre] = useState("");
  const [feedPlataforma, setFeedPlataforma] = useState<PlataformaFeed>("Click&Boat");
  const [feedUrl, setFeedUrl] = useState("");
  const [ultimaSincro, setUltimaSincro] = useState<string | null>(null);
  const origen = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => ""
  );

  const cargar = useCallback(async () => {
    const contextoActual = await obtenerContextoSesion();
    setContexto(contextoActual);
    const puede = contextoActual ? puedeVerCanales(contextoActual) : false;
    setAutorizado(puede);
    const empresaId = contextoActual?.empresaActivaId ?? null;
    if (!puede || !empresaId) {
      setCargando(false);
      return;
    }
    const esVistaAgencia = Boolean(
      contextoActual && !contextoActual.esAdminPlataforma && esAgenciaVip(contextoActual.empresaActiva),
    );
    if (esVistaAgencia) {
      // Agencia VIP (Joel / IMA Club): sus API keys de agencia y la flota de sus
      // acuerdos firmados por ambas partes. La RLS permite leer los barcos
      // autorizados aunque el acuerdo siga sin firma, así que aquí siempre se
      // filtra con `acuerdoFirmado` + `acuerdoCubreBarco`.
      const [{ data: keys, error: keysError }, { data: acuerdos, error: acuerdosError }] = await Promise.all([
        supabase
          .from("canales_api_keys")
          .select("*")
          .eq("empresa_id", empresaId)
          .order("created_at", { ascending: false }),
        supabase.from("acuerdos_agencia").select("*").eq("agencia_id", empresaId),
      ]);
      if (keysError) setError(keysError.message);
      else if (acuerdosError) setError(acuerdosError.message);
      const firmados = ((acuerdos ?? []) as unknown as AcuerdoParaFirma[]).filter((acuerdo) =>
        acuerdoFirmado(acuerdo),
      );
      const armadores = [
        ...new Set(firmados.filter((acuerdo) => acuerdo.flota_completa).map((acuerdo) => acuerdo.armador_id)),
      ];
      const barcoIds = [...new Set(firmados.flatMap((acuerdo) => acuerdo.barcos ?? []))];
      const mapa = new Map<string, Barco>();
      if (armadores.length > 0) {
        const { data, error: errorBarcos } = await supabase.from("barcos").select("*").in("empresa_id", armadores);
        if (errorBarcos) setError(errorBarcos.message);
        for (const barco of (data ?? []) as Barco[]) mapa.set(barco.id, barco);
      }
      if (barcoIds.length > 0) {
        const { data, error: errorBarcos } = await supabase.from("barcos").select("*").in("id", barcoIds);
        if (errorBarcos) setError(errorBarcos.message);
        for (const barco of (data ?? []) as Barco[]) mapa.set(barco.id, barco);
      }
      const barcosAgencia = [...mapa.values()]
        .filter((barco) =>
          firmados.some((acuerdo) =>
            acuerdo.flota_completa ? acuerdo.armador_id === barco.empresa_id : acuerdoCubreBarco(acuerdo, barco.id),
          ),
        )
        .sort((a, b) => a.nombre.localeCompare(b.nombre));
      setApiKeys((keys ?? []) as ApiKey[]);
      setBarcos(barcosAgencia);
      setFeeds([]);
      setReservasExternas([]);
      setCargando(false);
      return;
    }
    const [
      { data: keys, error: keysError },
      { data: listaBarcos, error: barcosError },
      { data: listaFeeds, error: feedsError },
      { data: listaReservas, error: reservasError },
    ] = await Promise.all([
      supabase
        .from("canales_api_keys")
        .select("*")
        .eq("empresa_id", empresaId)
        .order("created_at", { ascending: false }),
      supabase
        .from("barcos")
        .select("*")
        .eq("empresa_id", empresaId)
        .eq("es_historico", false)
        .order("nombre", { ascending: true }),
      supabase
        .from("canales_feeds_ical")
        .select("*")
        .eq("empresa_id", empresaId)
        .order("created_at", { ascending: false }),
      supabase
        .from("reservas_externas")
        .select("*")
        .eq("empresa_id", empresaId)
        .order("fecha_inicio", { ascending: false })
        .limit(25),
    ]);
    if (keysError) setError(keysError.message);
    else if (barcosError) setError(barcosError.message);
    else if (feedsError) setError(feedsError.message);
    else if (reservasError) setError(reservasError.message);
    setApiKeys((keys ?? []) as ApiKey[]);
    setBarcos((listaBarcos ?? []) as Barco[]);
    setFeeds((listaFeeds ?? []) as FeedIcal[]);
    setReservasExternas((listaReservas ?? []) as ReservaExterna[]);
    setCargando(false);
  }, [supabase]);

  useEffect(() => {
    const cargarInicial = async () => {
      await cargar();
    };
    void cargarInicial();
  }, [cargar]);

  const copiar = async (texto: string, mensaje = "Copiado al portapapeles.") => {
    try {
      await navigator.clipboard.writeText(texto);
      toast.success(mensaje);
    } catch {
      toast.error("No se pudo copiar automáticamente: cópialo a mano.");
    }
  };

  const crearKey = async (evento: React.FormEvent) => {
    evento.preventDefault();
    if (!nombreKey.trim()) return;
    setProcesando("crear-key");
    const resultado = await crearApiKeyCanales({ nombre: nombreKey.trim() });
    setProcesando(null);
    if (!resultado.ok) {
      toast.error(resultado.error);
      return;
    }
    setClaveNueva(resultado.data.clave);
    setNombreKey("");
    toast.success("API key creada. Cópiala ahora: no se mostrará otra vez.");
    await cargar();
  };

  const revocarKey = async (key: ApiKey) => {
    if (!window.confirm(`¿Revocar la API key «${key.nombre}»? Dejará de funcionar al instante.`)) return;
    setProcesando(key.id);
    const resultado = await revocarApiKeyCanales({ keyId: key.id });
    setProcesando(null);
    if (!resultado.ok) {
      toast.error(resultado.error);
      return;
    }
    toast.success("API key revocada.");
    await cargar();
  };

  const regenerarIcal = async (barco: Barco) => {
    if (!window.confirm(`¿Regenerar la URL iCal de «${barco.nombre}»? La anterior dejará de funcionar.`)) return;
    setProcesando(barco.id);
    const resultado = await regenerarTokenIcalBarco({ barcoId: barco.id });
    setProcesando(null);
    if (!resultado.ok) {
      toast.error(resultado.error);
      return;
    }
    toast.success("URL iCal regenerada.");
    await cargar();
  };

  const resumenLegible = (r: { feeds: number; bloqueos: number; cancelados: number; errores: number }) =>
    `${r.feeds} calendario(s): ${r.bloqueos} franjas bloqueadas, ${r.cancelados} liberadas${r.errores > 0 ? `, ${r.errores} con error` : ""}.`;

  const sincronizar = async (feedId?: string) => {
    setProcesando(feedId ? `sync-${feedId}` : "sync");
    const resultado = await sincronizarCanalesIcal(feedId ? { feedId } : {});
    setProcesando(null);
    if (!resultado.ok) {
      toast.error(resultado.error);
      return;
    }
    setUltimaSincro(new Date().toISOString());
    const fallos = resultado.data.detalles.filter((d) => !d.ok);
    if (fallos.length > 0 && resultado.data.errores >= resultado.data.feeds) {
      toast.error(fallos.map((f) => `${f.nombre}: ${f.error ?? "error"}`).join(" · "));
    } else if (fallos.length > 0) {
      toast.warning(`${resumenLegible(resultado.data)} Avisos: ${fallos.map((f) => f.nombre).join(", ")}.`);
    } else {
      toast.success(resumenLegible(resultado.data));
    }
    await cargar();
  };

  const agregarFeed = async (evento: React.FormEvent) => {
    evento.preventDefault();
    const barcoId = feedBarcoId || barcos[0]?.id || "";
    if (!barcoId) {
      toast.error("Elige un barco para el calendario.");
      return;
    }
    setProcesando("crear-feed");
    const resultado = await crearFeedIcal({
      barcoId,
      nombre: feedNombre.trim(),
      plataforma: feedPlataforma,
      urlIcal: feedUrl.trim(),
    });
    if (!resultado.ok) {
      setProcesando(null);
      toast.error(resultado.error);
      return;
    }
    const sincro = await sincronizarCanalesIcal({ feedId: resultado.data.feedId });
    setProcesando(null);
    setFeedNombre("");
    setFeedUrl("");
    if (!sincro.ok) toast.error(`Calendario añadido, pero la primera descarga falló: ${sincro.error}`);
    else {
      setUltimaSincro(new Date().toISOString());
      toast.success(`Calendario añadido. ${resumenLegible(sincro.data)}`);
    }
    await cargar();
  };

  const alternarFeed = async (feed: FeedIcal) => {
    if (feed.activo && !window.confirm(`¿Pausar «${feed.nombre}»? Se liberarán las franjas que bloquea.`)) return;
    setProcesando(`feed-${feed.id}`);
    const resultado = await alternarFeedIcal({ feedId: feed.id, activo: !feed.activo });
    setProcesando(null);
    if (!resultado.ok) {
      toast.error(resultado.error);
      return;
    }
    toast.success(feed.activo ? `Calendario pausado (${resultado.data.liberadas} reservas liberadas).` : "Calendario reactivado: pulsa Sincronizar para descargarlo.");
    await cargar();
  };

  const borrarFeed = async (feed: FeedIcal) => {
    if (!window.confirm(`¿Eliminar «${feed.nombre}»? Se liberarán las franjas que bloquea.`)) return;
    setProcesando(`feed-${feed.id}`);
    const resultado = await eliminarFeedIcal({ feedId: feed.id });
    setProcesando(null);
    if (!resultado.ok) {
      toast.error(resultado.error);
      return;
    }
    toast.success(`Calendario eliminado (${resultado.data.liberadas} reservas liberadas).`);
    await cargar();
  };

  const claseInput =
    "min-h-10 rounded-lg border border-slate-900/12 bg-white px-3 py-2 text-sm text-lux-ink outline-none focus:border-lux-sea";

  /** Agencia VIP (Joel / IMA Club): vista reducida a widget white-label + API key propia. */
  const vistaAgencia = Boolean(
    contexto && !contexto.esAdminPlataforma && esAgenciaVip(contexto.empresaActiva),
  );
  const empresaActivaId = contexto?.empresaActivaId ?? null;

  if (cargando) {
    return (
      <div className="surface rounded-2xl p-8 text-center text-slate-500">
        <LoaderCircle className="mx-auto mb-2 animate-spin" size={22} /> Cargando centro de canales…
      </div>
    );
  }

  if (!autorizado) {
    return (
      <div className="surface rounded-2xl p-8 text-center text-slate-500">
        El Centro de Canales Externos es exclusivo de Marc (armador), del administrador de plataforma y de las agencias VIP.
      </div>
    );
  }

  const urlFlota = origen ? `${origen}/api/canales/flota` : "/api/canales/flota";
  const urlWebhook = origen ? `${origen}/api/canales/reservas` : "/api/canales/reservas";
  const urlSincronizar = origen ? `${origen}/api/canales/sincronizar` : "/api/canales/sincronizar";
  const urlIcalDe = (barco: Barco) =>
    barco.ical_token ? `${origen ?? ""}/api/canales/ical/${barco.ical_token}.ics` : null;
  const nombreBarco = (id: string) => barcos.find((b) => b.id === id)?.nombre ?? "Barco";

  return (
    <div className="space-y-6">
      <PageHeaderNautico
        eyebrow="THE TRIBE · Bloque E"
        titulo="Centro de Canales Externos"
        subtitulo={
          vistaAgencia
            ? `Tu API key de agencia y tu widget white-label de disponibilidad. El widget solo muestra los barcos cubiertos por un acuerdo firmado por ambas partes${contexto?.empresaActiva?.empresaNombre ? ` · ${contexto.empresaActiva.empresaNombre}` : ""}.`
            : `Conecta tu flota con Click&Boat y Viator sin tocar código: una API key por canal y una URL iCal por barco con tus reservas y TBC en tiempo real. Solo Marc (armador) y el administrador${contexto?.empresaActiva?.empresaNombre ? ` · ${contexto.empresaActiva.empresaNombre}` : ""}.`
        }
        icono={CalendarSync}
        pills={
          vistaAgencia
            ? [
                { texto: `${barcos.length} barcos`, tono: "oro" },
                { texto: `${apiKeys.filter((k) => k.activa).length} keys activas`, tono: "cristal" },
              ]
            : [
                { texto: `${barcos.length} barcos`, tono: "oro" },
                { texto: `${apiKeys.filter((k) => k.activa).length} keys activas`, tono: "cristal" },
                { texto: `${feeds.filter((f) => f.activo).length} calendarios activos`, tono: "cristal" },
              ]
        }
      />

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-red-700">
          Error: {error}
        </div>
      )}

      {claveNueva && (
        <section data-seccion-tour="clave-nueva" className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 md:p-5">
          <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-emerald-700">
            <KeyRound size={13} /> API key creada · cópiala ahora
          </p>
          <p className="mt-2 break-all rounded-lg bg-white px-3 py-2 font-mono text-sm text-lux-ink">{claveNueva}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void copiar(claveNueva, "API key copiada.")}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
            >
              <Copy size={13} /> Copiar clave
            </button>
            <button
              type="button"
              onClick={() => setClaveNueva(null)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-600"
            >
              <X size={13} /> Ya la he guardado
            </button>
          </div>
          <p className="mt-2 text-[11px] text-emerald-800">
            Por seguridad solo se guarda su huella SHA-256: si la pierdes, revoca la clave y crea otra.
          </p>
        </section>
      )}

      <section data-seccion-tour="crear-api-key" className="card-luxury rounded-2xl p-4 md:p-5">
        <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
          <KeyRound size={13} className="text-lux-sea" /> Nueva API key para un canal
        </p>
        <form onSubmit={crearKey} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="min-w-56 flex-1">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Nombre del canal
            </span>
            <input
              value={nombreKey}
              onChange={(e) => setNombreKey(e.target.value)}
              required
              maxLength={80}
              placeholder="Ej. Click&Boat, Viator…"
              className={`${claseInput} w-full`}
            />
          </label>
          <button
            type="submit"
            disabled={procesando === "crear-key" || !nombreKey.trim()}
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-lux-sea px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
          >
            {procesando === "crear-key" ? <LoaderCircle className="animate-spin" size={15} /> : <KeyRound size={15} />}
            Crear clave
          </button>
        </form>
        <p className="mt-2 text-[11px] text-slate-500">
          {vistaAgencia ? (
            <>
              Esta clave identifica a tu agencia ante la API de THE TRIBE (webhook de reservas y sincronización).
              Se muestra completa una sola vez: guárdala en tu gestor de contraseñas.
            </>
          ) : (
            <>
              Endpoint de flota: <code className="rounded bg-slate-100 px-1">{urlFlota}</code> con cabecera{" "}
              <code className="rounded bg-slate-100 px-1">Authorization: Bearer &lt;tu clave&gt;</code> o{" "}
              <code className="rounded bg-slate-100 px-1">x-api-key</code>.
            </>
          )}
        </p>
      </section>

      <section data-seccion-tour="lista-api-keys" className="card-luxury rounded-2xl p-4 md:p-5">
        <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
          <KeyRound size={13} className="text-lux-sea" /> Tus API keys ({apiKeys.length})
        </p>
        {apiKeys.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">Sin API keys todavía. Crea la primera arriba para conectar Click&Boat o Viator.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {apiKeys.map((key) => (
              <div key={key.id} className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-slate-900/10 bg-white p-3">
                <div className="min-w-0">
                  <p className="truncate font-bold text-lux-ink">
                    {key.nombre}{" "}
                    <span className={key.activa ? "ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700" : "ml-2 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500"}>
                      {key.activa ? "Activa" : "Revocada"}
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Prefijo <code className="rounded bg-slate-100 px-1">{key.key_prefijo}…</code> · creada {fechaLegible(key.created_at)}
                    {key.ultimo_uso_el ? ` · último uso ${fechaLegible(key.ultimo_uso_el)}` : " · sin uso todavía"}
                  </p>
                </div>
                {key.activa && (
                  <button type="button" onClick={() => void revocarKey(key)} disabled={procesando === key.id} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-60">
                    {procesando === key.id ? <LoaderCircle className="animate-spin" size={13} /> : <X size={13} />} Revocar
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {!vistaAgencia && (
        <>
      <section data-seccion-tour="feeds-ical" className="card-luxury rounded-2xl p-4 md:p-5">
        <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
          <Rss size={13} className="text-lux-sea" /> URLs iCal por barco (Click&Boat / Viator)
        </p>
        {barcos.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">Sin barcos en la empresa activa.</p>
        ) : (
          <StaggerGrid className="mt-3 grid grid-cols-1 gap-2 xl:grid-cols-2">
            {barcos.map((barco) => {
              const urlIcal = urlIcalDe(barco);
              return (
                <StaggerItem key={barco.id}>
                  <InteractiveCard className="card-luxury rounded-xl p-3">
                    <p className="flex items-center gap-1.5 font-bold text-lux-ink">
                      <Ship size={13} className="text-lux-sea" /> {barco.nombre}
                      {!barco.activo ? (
                        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">Inactivo</span>
                      ) : null}
                    </p>
                    {urlIcal ? (
                      <p className="mt-1 break-all rounded-lg bg-slate-50 px-2 py-1.5 font-mono text-[11px] text-slate-600">{urlIcal}</p>
                    ) : (
                      <p className="mt-1 text-xs text-slate-400">Sin URL iCal asignada.</p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-2">
                      {urlIcal && (
                        <button type="button" onClick={() => void copiar(urlIcal, "URL iCal copiada.")} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-lux-sea px-3 py-1.5 text-xs font-bold text-white">
                          <Copy size={13} /> Copiar .ics
                        </button>
                      )}
                      <button type="button" onClick={() => void regenerarIcal(barco)} disabled={procesando === barco.id} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 disabled:opacity-60">
                        {procesando === barco.id ? <LoaderCircle className="animate-spin" size={13} /> : <RefreshCw size={13} />} Regenerar token
                      </button>
                    </div>
                  </InteractiveCard>
                </StaggerItem>
              );
            })}
          </StaggerGrid>
        )}
        <p className="mt-3 text-[11px] text-slate-500">
          Pega cada URL en Click&Boat/Viator como calendario externo: verán tus reservas confirmadas y los TBC activos como días ocupados, sin doble reserva.
        </p>
      </section>

      <section data-seccion-tour="feed-entrante-form" className="card-luxury rounded-2xl p-4 md:p-5">
        <p className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
          <CalendarDays size={13} className="text-lux-sea" /> Calendarios entrantes (.ics) de Click&Boat / Viator
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700">Auto cada 5 min</span>
        </p>
        <form onSubmit={agregarFeed} className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          <label>
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Barco</span>
            <select
              value={feedBarcoId || barcos[0]?.id || ""}
              onChange={(e) => setFeedBarcoId(e.target.value)}
              required
              className={`${claseInput} w-full`}
            >
              {barcos.map((barco) => (
                <option key={barco.id} value={barco.id}>
                  {barco.nombre}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Nombre</span>
            <input
              value={feedNombre}
              onChange={(e) => setFeedNombre(e.target.value)}
              required
              maxLength={80}
              placeholder="Ej. Click&Boat Ibiza"
              className={`${claseInput} w-full`}
            />
          </label>
          <label>
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Plataforma</span>
            <select
              value={feedPlataforma}
              onChange={(e) => setFeedPlataforma(e.target.value as PlataformaFeed)}
              className={`${claseInput} w-full`}
            >
              {PLATAFORMAS_FEED.map((plataforma) => (
                <option key={plataforma} value={plataforma}>
                  {plataforma}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">URL .ics del canal</span>
            <input
              value={feedUrl}
              onChange={(e) => setFeedUrl(e.target.value)}
              required
              maxLength={1000}
              placeholder="https://www.clickandboat.com/ical/…ics"
              className={`${claseInput} w-full`}
            />
          </label>
          <div className="flex flex-wrap items-center gap-2 md:col-span-2 xl:col-span-4">
            <button
              type="submit"
              disabled={procesando === "crear-feed" || barcos.length === 0}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-lux-sea px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
            >
              {procesando === "crear-feed" ? <LoaderCircle className="animate-spin" size={15} /> : <CalendarDays size={15} />}
              Añadir y sincronizar
            </button>
            <button
              type="button"
              onClick={() => void sincronizar()}
              disabled={procesando === "sync" || feeds.filter((f) => f.activo).length === 0}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 disabled:opacity-60"
            >
              {procesando === "sync" ? <LoaderCircle className="animate-spin" size={15} /> : <RefreshCw size={15} />}
              Sincronizar todos ahora
            </button>
            {ultimaSincro && (
              <span className="text-[11px] text-slate-500">Última sincronización: {fechaLegible(ultimaSincro)}</span>
            )}
          </div>
        </form>
        <p className="mt-2 text-[11px] text-slate-500">
          Solo se aceptan URLs <code className="rounded bg-slate-100 px-1">https</code> públicas. Cada evento del calendario bloquea las franjas del barco en la tabla de
          disponibilidad y desaparece cuando el canal lo elimina del .ics. <strong className="text-slate-600">Sincronización automática cada 5 minutos</strong> en
          segundo plano: el cron de la plataforma relee todos los calendarios activos y, si quieres forzarla, pulsa «Sincronizar todos ahora».
        </p>
      </section>

      <section data-seccion-tour="feeds-entrantes" className="card-luxury rounded-2xl p-4 md:p-5">
        <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
          <Rss size={13} className="text-lux-sea" /> Tus calendarios entrantes ({feeds.length})
        </p>
        {feeds.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">Sin calendarios entrantes. Añade el .ics que te da Click&Boat o Viator en el formulario de arriba.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {feeds.map((feed) => (
              <div key={feed.id} className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-slate-900/10 bg-white p-3">
                <div className="min-w-0">
                  <p className="truncate font-bold text-lux-ink">
                    {feed.nombre}{" "}
                    <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      {feed.plataforma}
                    </span>
                    <span
                      className={
                        feed.activo
                          ? "ml-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700"
                          : "ml-1 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500"
                      }
                    >
                      {feed.activo ? "Activo" : "Pausado"}
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    <Ship size={11} className="mr-1 inline text-lux-sea" />
                    {nombreBarco(feed.barco_id)} ·{" "}
                    {feed.ultimo_estado === "ok"
                      ? `última descarga ${fechaLegible(feed.ultima_sincronizacion_el)}`
                      : feed.ultimo_estado === "error"
                        ? `error en la última descarga (${fechaLegible(feed.ultima_sincronizacion_el)})`
                        : "sin descargar todavía"}
                    {resumenDeFeed(feed.ultimo_resumen)}
                  </p>
                  {feed.ultimo_estado === "error" && feed.ultimo_error && (
                    <p className="mt-1 rounded-lg bg-rose-50 px-2 py-1 text-[11px] text-rose-700">{feed.ultimo_error}</p>
                  )}
                  <p className="mt-1 break-all font-mono text-[11px] text-slate-400">{feed.url_ical}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void sincronizar(feed.id)}
                    disabled={procesando === `sync-${feed.id}` || !feed.activo}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-lux-sea px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                  >
                    {procesando === `sync-${feed.id}` ? <LoaderCircle className="animate-spin" size={13} /> : <RefreshCw size={13} />} Sincronizar
                  </button>
                  <button
                    type="button"
                    onClick={() => void alternarFeed(feed)}
                    disabled={procesando === `feed-${feed.id}`}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 disabled:opacity-60"
                  >
                    {procesando === `feed-${feed.id}` ? <LoaderCircle className="animate-spin" size={13} /> : <Power size={13} />}
                    {feed.activo ? "Pausar" : "Activar"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void borrarFeed(feed)}
                    disabled={procesando === `feed-${feed.id}`}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-60"
                  >
                    <Trash2 size={13} /> Eliminar
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section data-seccion-tour="reservas-externas" className="card-luxury rounded-2xl p-4 md:p-5">
        <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
          <CalendarDays size={13} className="text-lux-sea" /> Reservas externas recibidas ({reservasExternas.length})
        </p>
        {reservasExternas.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">
            Todavía no ha entrado ninguna reserva de canal. Aparecerán aquí en cuanto un .ics o el webhook bloqueen fechas.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="pb-2 pr-3">Barco</th>
                  <th className="pb-2 pr-3">Canal</th>
                  <th className="pb-2 pr-3">Fechas</th>
                  <th className="pb-2 pr-3">Estado</th>
                  <th className="pb-2">Origen</th>
                </tr>
              </thead>
              <tbody>
                {reservasExternas.map((reserva) => (
                  <tr key={reserva.id} className="border-t border-slate-900/5">
                    <td className="py-2 pr-3 font-semibold text-lux-ink">{nombreBarco(reserva.barco_id)}</td>
                    <td className="py-2 pr-3 text-slate-600">
                      {reserva.plataforma}
                      {reserva.cliente_nombre ? ` · ${reserva.cliente_nombre}` : ""}
                    </td>
                    <td className="py-2 pr-3 text-slate-600">
                      {diaLegible(reserva.fecha_inicio)}
                      {reserva.fecha_fin !== reserva.fecha_inicio ? ` → ${diaLegible(reserva.fecha_fin)}` : ""}
                      {reserva.hora_inicio ? ` · ${reserva.hora_inicio.slice(0, 5)}` : ""}
                    </td>
                    <td className="py-2 pr-3">
                      <span
                        className={
                          reserva.estado === "confirmada"
                            ? "rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-700"
                            : reserva.estado === "tbc"
                              ? "rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-violet-700"
                              : "rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500"
                        }
                      >
                        {reserva.estado === "confirmada"
                          ? "Bloqueando"
                          : reserva.estado === "tbc"
                            ? "TBC temporal"
                            : "Cancelada"}
                      </span>
                      {reserva.estado === "tbc" && reserva.expira_el && (
                        <span className="mt-1 block text-[10px] text-slate-500">
                          vence {new Date(reserva.expira_el).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" })}
                        </span>
                      )}
                    </td>
                    <td className="py-2 text-slate-500">{reserva.origen === "webhook" ? "Webhook" : "iCal"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-[11px] text-slate-500">
          Las reservas confirmadas bloquean las franjas del barco en esas fechas (estado{" "}
          <code className="rounded bg-slate-100 px-1">reservado</code>) y también salen en tu URL iCal y en la API de flota.
          Los bloqueos <code className="rounded bg-slate-100 px-1">tbc</code> retienen la franja como opción temporal
          (se ven en ámbar en el calendario) y se liberan solos al vencer o al recibir la confirmación o cancelación.
        </p>
      </section>

      <section data-seccion-tour="importar-ics" className="card-luxury rounded-2xl p-4 md:p-5">
          <h2 className="mb-1 flex items-center gap-2 text-sm font-bold text-slate-800">
            Importar calendario .ics manualmente
          </h2>
          <ImportarIcsManual barcos={barcos} onImportado={() => void cargar()} />
        </section>
        </>
      )}

        <section data-seccion-tour="embed-disponibilidad" className="card-luxury rounded-2xl p-4 md:p-5">
          <h2 className="mb-1 flex items-center gap-2 text-sm font-bold text-slate-800">
            Widget de disponibilidad para tu web
          </h2>
          <SnippetEmbed
            barcos={barcos}
            origen={origen}
            agenciaId={vistaAgencia ? empresaActivaId : null}
            empresaId={vistaAgencia ? null : empresaActivaId}
          />
          <p className="mt-2 text-[11px] text-slate-500">
            {vistaAgencia
              ? "Widget white-label: lleva tu logo y tu color de marca y solo muestra los barcos con acuerdo firmado por ambas partes. Puedes publicar toda tu flota o un barco concreto, en castellano o en inglés, y tus clientes nunca ven datos personales: solo franjas libres, en proceso, ocupadas o bloqueadas."
              : "El widget muestra la disponibilidad en tiempo real (solo lectura, sin datos de clientes). Solo se renderiza para empresas con nivel de agente VIP."}
          </p>
        </section>

      {!vistaAgencia && (
        <>
        <section data-seccion-tour="guia-webhook" className="card-luxury rounded-2xl p-4 md:p-5">
        <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
          <Webhook size={13} className="text-lux-sea" /> Webhook de reservas y sincronización programada
        </p>
        <div className="mt-3 space-y-4 text-sm text-slate-600">
          <div>
            <p className="font-bold text-lux-ink">1. Alta o cancelación de una reserva</p>
            <p className="mt-1">
              <code className="rounded bg-slate-100 px-1">POST {urlWebhook}</code> con cabecera{" "}
              <code className="rounded bg-slate-100 px-1">Authorization: Bearer &lt;API key&gt;</code> o{" "}
              <code className="rounded bg-slate-100 px-1">x-api-key</code>.
            </p>
            <pre className="mt-2 overflow-x-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
{`curl -X POST "${urlWebhook}" \\
  -H "Authorization: Bearer $CLAVE" \\
  -H "Content-Type: application/json" \\
  -d '{
    "uid_externo": "CB-99231",
    "barco_id": "${barcos[0]?.id ?? "<uuid-del-barco>"}",
    "plataforma": "Click&Boat",
    "fecha_inicio": "2026-07-12",
    "fecha_fin": "2026-07-14",
    "cliente_nombre": "Julia M.",
    "importe": 1450,
    "moneda": "EUR",
    "estado": "confirmada"
  }'`}
            </pre>
            <p className="mt-2 text-[11px] text-slate-500">
              Enviar <code className="rounded bg-slate-100 px-1">&quot;estado&quot;: &quot;cancelada&quot;</code> con el mismo{" "}
              <code className="rounded bg-slate-100 px-1">uid_externo</code> libera las franjas.{" "}
              <code className="rounded bg-slate-100 px-1">clave_franja</code> es opcional: si se omite se bloquean todas las franjas de la empresa.
            </p>
            <pre className="mt-2 overflow-x-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
{`curl -X POST "${urlWebhook}" \\
  -H "Authorization: Bearer $CLAVE" \\
  -H "Content-Type: application/json" \\
  -d '{
    "uid_externo": "IMA-7781",
    "barco_id": "${barcos[0]?.id ?? "<uuid-del-barco>"}",
    "plataforma": "IMA Club",
    "fecha_inicio": "2026-07-12",
    "fecha_fin": "2026-07-12",
    "estado": "tbc",
    "expira_el": "2026-07-09T18:00:00Z"
  }'`}
            </pre>
            <p className="mt-2 text-[11px] text-slate-500">
              <code className="rounded bg-slate-100 px-1">&quot;estado&quot;: &quot;tbc&quot;</code> retiene la franja como opción temporal
              (se ve en ámbar en el calendario). Si se omite <code className="rounded bg-slate-100 px-1">expira_el</code> se suman los minutos TBC de
              Configuración (4320 min = 72 h por defecto); al vencer se libera sola cada minuto. Reenviar el mismo{" "}
              <code className="rounded bg-slate-100 px-1">uid_externo</code> con <code className="rounded bg-slate-100 px-1">&quot;estado&quot;: &quot;confirmada&quot;</code>{" "}
              promueve el TBC a reserva confirmada y con <code className="rounded bg-slate-100 px-1">&quot;estado&quot;: &quot;cancelada&quot;</code> lo libera.
            </p>
          </div>
          <div>
            <p className="font-bold text-lux-ink">2. Sincronización automática cada 5 minutos</p>
            <p className="mt-1">
              La plataforma ya ejecuta un cron interno cada 5 minutos que descarga tus calendarios activos, actualiza las reservas externas y libera lo cancelado: no tienes que
              programar nada. Si además quieres lanzarla desde fuera, llama a <code className="rounded bg-slate-100 px-1">POST {urlSincronizar}</code> con la misma API key
              (descarga todos los calendarios activos y devuelve el resumen en JSON).
            </p>
          </div>
          <div>
            <p className="font-bold text-lux-ink">3. Códigos de respuesta</p>
            <p className="mt-1">
              <code className="rounded bg-slate-100 px-1">201</code> reserva o TBC creado · <code className="rounded bg-slate-100 px-1">200</code> cancelación ·{" "}
              <code className="rounded bg-slate-100 px-1">401</code> API key no válida · <code className="rounded bg-slate-100 px-1">404</code> barco ajeno ·{" "}
              <code className="rounded bg-slate-100 px-1">409</code> franja ya ocupada por una reserva real o un TBC de agencia ·{" "}
              <code className="rounded bg-slate-100 px-1">422</code> datos incompletos · <code className="rounded bg-slate-100 px-1">429</code> demasiadas peticiones.
            </p>
          </div>
        </div>
      </section>

      <section data-seccion-tour="guia-conexion" className="card-luxury rounded-2xl p-4 md:p-5">
        <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
          <Link2 size={13} className="text-lux-sea" /> Cómo conectar Click&Boat y Viator
        </p>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-600">
          <li><strong className="text-lux-ink">Click&Boat:</strong> crea una API key arriba, pásasela a su equipo de conectividad y comparte la URL <code className="rounded bg-slate-100 px-1">.ics</code> de cada barco como calendario de disponibilidad.</li>
          <li><strong className="text-lux-ink">Viator:</strong> crea otra API key (o reutiliza una) y entrega el endpoint <code className="rounded bg-slate-100 px-1">{urlFlota}</code> con la clave en <code className="rounded bg-slate-100 px-1">Authorization: Bearer</code> o <code className="rounded bg-slate-100 px-1">x-api-key</code>.</li>
          <li>La flota se lee en tiempo real con la ficha completa de cada barco: fotos, ficha técnica extendida, experiencias, modalidad de tarifa, horarios por tramos 2027, tarifas con precio final, incluidos gratuitos, extras de pago y disponibilidad (ocupados y TBC vigentes) en el rango <code className="rounded bg-slate-100 px-1">desde</code>–<code className="rounded bg-slate-100 px-1">hasta</code> que pidas. Nunca se exponen el seguro privado ni datos de clientes.</li>
          <li>Si una URL se filtra, <strong className="text-lux-ink">regenera el token</strong>; si una clave se compromete, <strong className="text-lux-ink">revócala</strong> y crea una nueva.</li>
        </ol>
      </section>
        </>
      )}
    </div>
  );
}
