"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import Link from "next/link";
import { createClient } from "@/utils/client";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Search, Ship, X } from "lucide-react";
import { liberarTbc, liberarTbcExpirados } from "@/app/actions/disponibilidad";
import { obtenerContextoSesion } from "@/app/actions/sesion";
import { listarTramosTemporada } from "@/app/actions/franjas";
import { FRANJAS_POR_DEFECTO, formatearClaveFranja, ordenarFranjasPorHora } from "@/utils/franjas";
import {
  franjasTramoAFranjas,
  tramoVigente,
  type TramoTemporada,
} from "@/utils/horarios-temporada";
import type { ClaveTraduccion } from "@/utils/i18n";
import { normalizarFichaExtendida, resumenFichaTecnica } from "@/utils/ficha-barco";
import { tieneTipo } from "@/utils/sesion";
import {
  COLUMNAS_ACUERDO_FIRMA,
  acuerdoCubreBarco,
  acuerdoFirmado,
  type AcuerdoParaFirma,
} from "@/utils/acuerdos";
import PageHeaderNautico from "../components/PageHeaderNautico";
import { useIdioma } from "../components/IdiomaProvider";

/* -----------------------------------------------------------------------------
 * Tipos del calendario de flota (0048: doble vista Por barco / Por día)
 * -------------------------------------------------------------------------- */

type Boat = {
  id: string;
  nombre: string;
  capacidad: number | null;
  imagenes: string[] | null;
  ficha_extendida: unknown;
};

type SlotFila = {
  id: string;
  barco_id: string | null;
  fecha: string;
  clave_franja: string;
  estado: string | null;
  expires_at: string | null;
  /** Bloqueo creado por un canal externo (feed .ics o webhook, 0042). */
  reserva_externa_id: string | null;
};

/** Reserva/bloqueo externo que origina una franja (plataforma del canal). */
type CanalBloqueo = { id: string; plataforma: string; resumen: string | null };

/** Reserva de canal externo que cae dentro del mes visible. */
type ExternaDia = {
  id: string;
  barco_id: string;
  plataforma: string;
  resumen: string | null;
  cliente_nombre: string | null;
  fecha_inicio: string;
  fecha_fin: string;
  /** 0050: `tbc` (retención temporal del canal) o `confirmada`. */
  estado: string | null;
  /** 0050: vencimiento del TBC del canal. */
  expira_el: string | null;
};

type TarifaBarco = {
  id: string;
  duracion_horas: number;
  price: number;
  route: string | null;
  discount_pct: number | null;
};

type VistaCalendario = "barco" | "dia";

/* -----------------------------------------------------------------------------
 * Utilidades de fecha (todo en ISO local `YYYY-MM-DD`, sin zonas horarias)
 * -------------------------------------------------------------------------- */

const DIAS_SEMANA: ClaveTraduccion[] = [
  "calendario.dia.lun",
  "calendario.dia.mar",
  "calendario.dia.mie",
  "calendario.dia.jue",
  "calendario.dia.vie",
  "calendario.dia.sab",
  "calendario.dia.dom",
];

/** Leyenda de estados de una franja (mismos tonos que `estiloSlot`). */
const LEYENDA_ESTADOS: { texto: ClaveTraduccion; clases: string }[] = [
  { texto: "calendario.estado-disponible", clases: "border-emerald-500/40 bg-emerald-500/10" },
  { texto: "calendario.estado-bloqueado", clases: "border-slate-400/40 bg-slate-500/15" },
  { texto: "calendario.estado-tbc", clases: "border-violet-400/50 bg-violet-500/10" },
  { texto: "calendario.estado-reservado", clases: "border-rose-500/50 bg-rose-500/10" },
  { texto: "calendario.estado-canal-externo", clases: "border-amber-400/50 bg-amber-500/10" },
];

function aIso(valor: Date): string {
  const y = valor.getFullYear();
  const m = String(valor.getMonth() + 1).padStart(2, "0");
  const d = String(valor.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function desdeIso(valor: string): Date {
  const [y, m, d] = valor.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function primerDiaMes(anio: number, mes: number): string {
  return aIso(new Date(anio, mes, 1));
}

function ultimoDiaMes(anio: number, mes: number): string {
  return aIso(new Date(anio, mes + 1, 0));
}

function fechaLarga(iso: string, locale: string): string {
  const texto = desdeIso(iso).toLocaleDateString(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export default function CalendarPage() {
  const [boats, setBoats] = useState<Boat[]>([]);
  const [cargando, setCargando] = useState(true);
  /** Día seleccionado (vista Por día y tarjetas de la vista Por barco). */
  const [fecha, setFecha] = useState<string>(() => aIso(new Date()));
  /** Mes visible en el mini-calendario y rango de datos que se carga. */
  const [mesRef, setMesRef] = useState(() => {
    const hoy = new Date();
    return { anio: hoy.getFullYear(), mes: hoy.getMonth() };
  });
  const [vista, setVista] = useState<VistaCalendario>("barco");
  const [busqueda, setBusqueda] = useState("");
  const [slots, setSlots] = useState<SlotFila[]>([]);
  const [externas, setExternas] = useState<ExternaDia[]>([]);
  const [canales, setCanales] = useState<Record<string, CanalBloqueo>>({});
  const [trabajando, setTrabajando] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [liberando, setLiberando] = useState(false);
  /** Agencia sin rol de armador: calendario en modo consulta (0047). */
  const [modoConsulta, setModoConsulta] = useState(false);
  /** Barco cuyo modal de detalle está abierto. */
  const [detalleBarco, setDetalleBarco] = useState<Boat | null>(null);
  const [tarifasBarco, setTarifasBarco] = useState<TarifaBarco[]>([]);
  /**
   * Tramos horarios de la temporada del día activo (`temporada_tramos`, 0043):
   * sustituyen al catálogo por defecto cuando la fecha cae dentro de un tramo.
   */
  const [tramos, setTramos] = useState<TramoTemporada[]>([]);

  const supabase = useMemo(() => createClient(), []);
  const { t, idioma } = useIdioma();
  const locale = idioma === "en" ? "en-GB" : "es-ES";
  const anioFecha = fecha.slice(0, 4);

  // Horarios de temporada del año del día activo (se recargan al cambiar de año).
  useEffect(() => {
    let activo = true;
    const cargarTramos = async () => {
      const resultado = await listarTramosTemporada({ temporada: Number(anioFecha) });
      if (!activo) return;
      setTramos(resultado.ok ? resultado.data : []);
    };
    void cargarTramos();
    return () => {
      activo = false;
    };
  }, [anioFecha]);

  const fetchBoats = useCallback(async () => {
    try {
      const [contexto, barcosRes] = await Promise.all([
        obtenerContextoSesion(),
        // 0058: la flota histórica importada de los PDF no se opera en el calendario.
        supabase
          .from("barcos")
          .select("id, nombre, capacidad, imagenes, ficha_extendida")
          .eq("es_historico", false)
          .order("nombre"),
      ]);

      if (barcosRes.error) throw barcosRes.error;
      let filas = (barcosRes.data ?? []) as Boat[];
      const empresaActiva = contexto?.empresaActiva ?? null;
      const consulta =
        Boolean(empresaActiva) &&
        !contexto?.esAdminPlataforma &&
        !tieneTipo(empresaActiva, "armador") &&
        tieneTipo(empresaActiva, "agencia");
      setModoConsulta(consulta);

      // La agencia solo consulta barcos con un acuerdo firmado por ambas partes.
      if (consulta && empresaActiva) {
        const { data: acuerdos } = await supabase
          .from("acuerdos_agencia")
          .select(COLUMNAS_ACUERDO_FIRMA)
          .eq("agencia_id", empresaActiva.empresaId);
        const vigentes = ((acuerdos ?? []) as AcuerdoParaFirma[]).filter(acuerdoFirmado);
        filas = filas.filter((barco) =>
          vigentes.some((acuerdo) => acuerdoCubreBarco(acuerdo, barco.id)),
        );
      }

      setBoats(filas);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar los barcos");
    } finally {
      setCargando(false);
    }
  }, [supabase]);

  /**
   * Carga de todo el mes visible de una sola vez (0048): franjas ocupadas de
   * toda la flota + reservas de canales externos que pisan cualquier día.
   */
  const fetchMes = useCallback(async () => {
    if (boats.length === 0) {
      setSlots([]);
      setExternas([]);
      setCanales({});
      return;
    }

    const desde = primerDiaMes(mesRef.anio, mesRef.mes);
    const hasta = ultimoDiaMes(mesRef.anio, mesRef.mes);
    const ids = boats.map((barco) => barco.id);

    const [disponibilidadRes, externasRes] = await Promise.all([
      supabase
        .from("disponibilidad")
        .select("id, barco_id, fecha, clave_franja, estado, expires_at, reserva_externa_id")
        .in("barco_id", ids)
        .gte("fecha", desde)
        .lte("fecha", hasta),
      supabase
        .from("reservas_externas")
        .select("id, barco_id, plataforma, resumen, cliente_nombre, fecha_inicio, fecha_fin, estado, expira_el")
        .in("barco_id", ids)
        .in("estado", ["confirmada", "tbc"])
        .lte("fecha_inicio", hasta)
        .gte("fecha_fin", desde),
    ]);

    if (disponibilidadRes.error) {
      setError(disponibilidadRes.error.message);
      return;
    }

    setSlots((disponibilidadRes.data ?? []) as SlotFila[]);

    // 0050: las retenciones TBC del canal se ven en ámbar mientras estén vivas.
    const ahoraMs = Date.now();
    const filasExternas = ((externasRes.data ?? []) as ExternaDia[]).filter(
      (fila) =>
        fila.estado !== "tbc" || !fila.expira_el || new Date(fila.expira_el).getTime() > ahoraMs,
    );
    setExternas(filasExternas);

    // Plataforma del canal que bloquea cada franja (reservas_externas, 0042).
    const mapa: Record<string, CanalBloqueo> = {};
    for (const externa of filasExternas) {
      mapa[externa.id] = {
        id: externa.id,
        plataforma: externa.plataforma,
        resumen: externa.resumen,
      };
    }
    setCanales(mapa);
  }, [supabase, boats, mesRef]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchBoats();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchBoats]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchMes();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchMes]);

  /** Alterna una franja de un barco en un día (bloquear / liberar). */
  const toggleSlot = async (barcoId: string, dia: string, clave: string) => {
    if (modoConsulta) {
      toast.info(t("calendario.consulta-toast"));
      return;
    }

    const llave = `${barcoId}|${dia}|${clave}`;
    const existente = slots.find(
      (slot) => slot.barco_id === barcoId && slot.fecha === dia && slot.clave_franja === clave,
    );

    setTrabajando(llave);
    try {
      if (existente) {
        // Bloqueo de canal externo (Click&Boat, Viator, webhook…): lo gestiona la
        // sincronización, así que no se libera ni se borra a mano desde aquí.
        if (existente.reserva_externa_id) {
          const canal = canales[existente.reserva_externa_id];
          toast.info(
            `${t("calendario.canal-toast-inicio")} ${canal?.plataforma ?? t("calendario.canal-desconocido")}. ${t("calendario.canal-toast-nota")}`,
          );
          return;
        }

        // Un TBC se libera con la RPC (respeta permisos y avisa si procede).
        if (existente.estado === "tbc") {
          const result = await liberarTbc({ barcoId, fecha: dia, claveFranja: clave });
          if (!result.ok) {
            setError(t("calendario.error-liberar-tbc") + " " + result.error);
            return;
          }
          setError(null);
          setSlots((prev) => prev.filter((slot) => slot.id !== existente.id));
          toast.success(t("calendario.tbc-liberado"));
          return;
        }

        const { error } = await supabase.from("disponibilidad").delete().eq("id", existente.id);
        if (error) {
          setError(error.message);
          return;
        }
        setError(null);
        setSlots((prev) => prev.filter((slot) => slot.id !== existente.id));
        return;
      }

      const { data, error } = await supabase
        .from("disponibilidad")
        .insert([{ barco_id: barcoId, fecha: dia, clave_franja: clave, estado: "bloqueado" }])
        .select("id, barco_id, fecha, clave_franja, estado, expires_at, reserva_externa_id")
        .single();

      if (error) {
        setError(error.message);
        return;
      }
      if (data) {
        setError(null);
        setSlots((prev) => [...prev, data as SlotFila]);
      }
    } finally {
      setTrabajando(null);
    }
  };

  /** Abre el modal de detalle del barco y carga sus tarifas. */
  const abrirDetalle = async (barco: Boat) => {
    setDetalleBarco(barco);
    setTarifasBarco([]);
    const { data } = await supabase
      .from("tarifas")
      .select("id, duracion_horas, price, route, discount_pct")
      .eq("barco_id", barco.id)
      .order("duracion_horas", { ascending: true });
    setTarifasBarco((data ?? []) as TarifaBarco[]);
  };

  const handleLiberarExpirados = async () => {
    if (modoConsulta) {
      toast.info(t("calendario.consulta-toast"));
      return;
    }
    setLiberando(true);
    const result = await liberarTbcExpirados();
    if (!result.ok) {
      setError(t("calendario.error-liberar-expirados") + " " + result.error);
    } else {
      setError(null);
      if (result.data.liberados > 0) {
        await fetchMes();
        toast.success(`${result.data.liberados} ${t("calendario.tbc-expirados-liberados")}`);
      } else {
        toast.info(t("calendario.sin-tbc-caducados"));
      }
    }
    setLiberando(false);
  };

  /* ------------------------- Datos derivados de la vista ------------------------- */

  /** Título del periodo: nombre del día en vista Por día, mes en Por barco. */
  const tituloPeriodo = useMemo(() => {
    if (vista === "dia") return fechaLarga(fecha, locale);
    const texto = new Date(mesRef.anio, mesRef.mes, 1).toLocaleDateString(locale, {
      month: "long",
      year: "numeric",
    });
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  }, [vista, fecha, mesRef, locale]);

  /** Tramo de temporada que cubre el día activo (manda sobre el catálogo). */
  const tramoDelDia = useMemo(() => tramoVigente(tramos, fecha), [tramos, fecha]);

  /**
   * Franjas del día seleccionado: las del tramo de temporada vigente (o el
   * catálogo por defecto si no hay tramo) más las claves extra que ya existan
   * en `disponibilidad` para ese día.
   */
  const clavesDia = useMemo(() => {
    const base = tramoDelDia ? franjasTramoAFranjas(tramoDelDia) : FRANJAS_POR_DEFECTO;
    const claves = ordenarFranjasPorHora(base).map((franja) => franja.clave);
    const extras = new Set<string>();
    for (const slot of slots) {
      if (slot.fecha !== fecha || !slot.clave_franja) continue;
      if (!claves.includes(slot.clave_franja)) extras.add(slot.clave_franja);
    }
    return [...claves, ...Array.from(extras).sort()];
  }, [tramoDelDia, slots, fecha]);

  /** Índice rápido `barco|fecha|clave` → fila de `disponibilidad`. */
  const mapaSlots = useMemo(() => {
    const mapa = new Map<string, SlotFila>();
    for (const slot of slots) {
      if (!slot.barco_id) continue;
      mapa.set(`${slot.barco_id}|${slot.fecha}|${slot.clave_franja}`, slot);
    }
    return mapa;
  }, [slots]);

  /** Barcos visibles tras el buscador de flota. */
  const flotaFiltrada = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    if (!texto) return boats;
    return boats.filter((barco) => barco.nombre.toLowerCase().includes(texto));
  }, [boats, busqueda]);

  /** Celdas del mini-calendario, con la semana empezando en lunes. */
  const celdasMes = useMemo(() => {
    const total = new Date(mesRef.anio, mesRef.mes + 1, 0).getDate();
    const huecos = (new Date(mesRef.anio, mesRef.mes, 1).getDay() + 6) % 7;
    const celdas: { clave: string; dia: number | null; fecha: string | null }[] = [];
    for (let i = 0; i < huecos; i += 1) {
      celdas.push({ clave: `hueco-${i}`, dia: null, fecha: null });
    }
    for (let dia = 1; dia <= total; dia += 1) {
      const iso = aIso(new Date(mesRef.anio, mesRef.mes, dia));
      celdas.push({ clave: iso, dia, fecha: iso });
    }
    return celdas;
  }, [mesRef]);

  /** Reservas de canales externos que pisan el día seleccionado. */
  const externasDelDia = useMemo(
    () => externas.filter((ext) => ext.fecha_inicio <= fecha && ext.fecha_fin >= fecha),
    [externas, fecha],
  );

  /** Ocupación por día (punto de color en el mini-calendario). */
  const ocupacionPorDia = useMemo(() => {
    const conteo: Record<string, number> = {};
    for (const slot of slots) conteo[slot.fecha] = (conteo[slot.fecha] ?? 0) + 1;
    for (const ext of externas) {
      let cursor = desdeIso(ext.fecha_inicio);
      const fin = desdeIso(ext.fecha_fin);
      let guardia = 0;
      while (cursor <= fin && guardia < 400) {
        const iso = aIso(cursor);
        conteo[iso] = (conteo[iso] ?? 0) + 1;
        cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1);
        guardia += 1;
      }
    }
    return conteo;
  }, [slots, externas]);

  const hoyIso = aIso(new Date());

  /** Mueve el periodo: un día en vista Por día, un mes en vista Por barco. */
  const mover = (delta: number) => {
    if (vista === "dia") {
      const actual = desdeIso(fecha);
      const nueva = new Date(actual.getFullYear(), actual.getMonth(), actual.getDate() + delta);
      setFecha(aIso(nueva));
      setMesRef({ anio: nueva.getFullYear(), mes: nueva.getMonth() });
      return;
    }
    setMesRef((prev) => {
      const nueva = new Date(prev.anio, prev.mes + delta, 1);
      return { anio: nueva.getFullYear(), mes: nueva.getMonth() };
    });
  };

  const irHoy = () => {
    const hoy = new Date();
    setFecha(aIso(hoy));
    setMesRef({ anio: hoy.getFullYear(), mes: hoy.getMonth() });
  };

  /** Estado visual de una franja: colores `boat_status` + canal externo. */
  const estiloSlot = (
    barcoId: string,
    clave: string,
  ): { clases: string; etiqueta: string; disponible: boolean; canal?: CanalBloqueo; slot?: SlotFila } => {
    const slot = mapaSlots.get(`${barcoId}|${fecha}|${clave}`);
    const canal = slot?.reserva_externa_id ? canales[slot.reserva_externa_id] : undefined;
    if (canal) {
      return {
        clases: "border-amber-400/50 bg-amber-500/10 text-amber-200",
        // 0050: retención TBC del canal (estado de disponibilidad `tbc`).
        etiqueta: slot?.estado === "tbc" ? `${canal.plataforma} · TBC` : canal.plataforma,
        disponible: false,
        canal,
        slot,
      };
    }
    if (slot?.estado === "reservado") {
      return {
        clases: "border-rose-500/50 bg-rose-500/10 text-rose-200",
        etiqueta: t("calendario.estado-reservado"),
        disponible: false,
        slot,
      };
    }
    if (slot?.estado === "tbc") {
      return {
        clases: "border-violet-400/50 bg-violet-500/10 text-violet-200",
        etiqueta: t("calendario.estado-tbc"),
        disponible: false,
        slot,
      };
    }
    if (slot) {
      return {
        clases: "border-slate-400/40 bg-slate-500/15 text-slate-300",
        etiqueta: t("calendario.estado-bloqueado"),
        disponible: false,
        slot,
      };
    }
    return {
      clases: "border-emerald-500/40 bg-emerald-500/10 text-emerald-200",
      etiqueta: t("calendario.estado-disponible"),
      disponible: true,
    };
  };

  /** Ficha técnica normalizada y filas legibles del barco abierto en el modal. */
  const fichaDetalle = useMemo(
    () => normalizarFichaExtendida(detalleBarco?.ficha_extendida),
    [detalleBarco],
  );
  const filasFicha = useMemo(() => resumenFichaTecnica(fichaDetalle), [fichaDetalle]);

  return (
    <div className="space-y-6">
      <PageHeaderNautico
        eyebrow={t("calendario.eyebrow")}
        titulo={t("calendario.titulo")}
        subtitulo={t("calendario.subtitulo")}
        acciones={
          modoConsulta ? undefined : (
            <button
              onClick={handleLiberarExpirados}
              disabled={liberando}
              className="btn-lux-ghost disabled:opacity-50"
            >
              {liberando ? t("calendario.liberando") : t("calendario.liberar-expirados")}
            </button>
          )
        }
      />

      {error && <div className="bg-red-500/10 border border-red-500 text-red-500 p-4 rounded-lg">Error: {error}</div>}

      {modoConsulta && (
        <div
          data-seccion-tour="calendario-consulta"
          className="rounded-xl border border-amber-400/50 bg-amber-500/10 p-4 text-sm text-amber-200"
        >
          {t("calendario.aviso-consulta")}
        </div>
      )}

      {/* TOOLBAR (0048): periodo, buscador de flota y conmutador Por barco / Por día */}
      <div
        data-seccion-tour="selector-disponibilidad"
        className="surface flex flex-col gap-3 rounded-2xl p-4 lg:flex-row lg:items-center lg:justify-between"
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => mover(-1)}
            aria-label={t("calendario.periodo-anterior")}
            className="rounded-xl border border-white/15 bg-white/5 p-2 text-slate-200 transition hover:bg-white/10"
          >
            <ChevronLeft size={16} />
          </button>
          <span className="min-w-[150px] text-center text-sm font-semibold capitalize text-white">
            {tituloPeriodo}
          </span>
          <button
            type="button"
            onClick={() => mover(1)}
            aria-label={t("calendario.periodo-siguiente")}
            className="rounded-xl border border-white/15 bg-white/5 p-2 text-slate-200 transition hover:bg-white/10"
          >
            <ChevronRight size={16} />
          </button>
          <button
            type="button"
            data-seccion-tour="boton-hoy"
            onClick={irHoy}
            className="rounded-xl border border-lux-turquoise/40 bg-lux-turquoise/10 px-3 py-2 text-xs font-bold uppercase tracking-wider text-lux-aqua transition hover:bg-lux-turquoise/20"
          >
            {t("calendario.hoy")}
          </button>
          {tramoDelDia && (
            <span
              data-seccion-tour="tramo-horario-activo"
              title={tramoDelDia.nombre}
              className="hidden max-w-[220px] truncate rounded-full border border-lux-gold/40 bg-lux-gold/10 px-3 py-1 text-[11px] font-semibold text-lux-gold xl:inline-block"
            >
              {t("calendario.tramo-activo")}: {tramoDelDia.nombre}
            </span>
          )}
        </div>

        <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center lg:max-w-xl">
          <div
            data-seccion-tour="buscador-flota"
            className="flex flex-1 items-center gap-2 rounded-xl border border-white/15 bg-[#0b1120] px-3"
          >
            <Search size={15} className="shrink-0 text-slate-400" />
            <input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder={t("calendario.buscar-barco-placeholder")}
              aria-label={t("calendario.buscar-barco")}
              className="w-full bg-transparent py-2 text-sm text-white outline-none"
            />
          </div>
          <input
            type="date"
            data-seccion-tour="selector-fecha"
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            aria-label={t("calendario.fecha")}
            className="rounded-xl border border-white/15 bg-[#0b1120] px-3 py-2 text-sm text-white outline-none focus:border-lux-turquoise"
          />
        </div>

        <div data-seccion-tour="toggle-vista" className="inline-flex rounded-xl border border-white/15 bg-white/5 p-1">
          <button
            type="button"
            data-tour-tab="calendario-barco"
            onClick={() => setVista("barco")}
            aria-pressed={vista === "barco"}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              vista === "barco" ? "bg-lux-turquoise/20 text-lux-aqua" : "text-slate-300 hover:text-white"
            }`}
          >
            {t("calendario.vista-barco")}
          </button>
          <button
            type="button"
            data-tour-tab="calendario-dia"
            onClick={() => setVista("dia")}
            aria-pressed={vista === "dia"}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              vista === "dia" ? "bg-lux-turquoise/20 text-lux-aqua" : "text-slate-300 hover:text-white"
            }`}
          >
            {t("calendario.vista-dia")}
          </button>
        </div>
      </div>

      {vista === "barco" ? (
        <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
          {/* Mini-calendario del mes, semana de lunes a domingo */}
          <aside data-seccion-tour="mini-calendario" className="surface h-fit rounded-2xl p-4">
            <p className="mb-3 text-center text-sm font-semibold capitalize text-white">
              {new Date(mesRef.anio, mesRef.mes, 1).toLocaleDateString(locale, {
                month: "long",
                year: "numeric",
              })}
            </p>
            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold uppercase tracking-wider text-sky-200/60">
              {DIAS_SEMANA.map((dia) => (
                <span key={dia}>{t(dia)}</span>
              ))}
            </div>
            <div className="mt-2 grid grid-cols-7 gap-1">
              {celdasMes.map((celda) => {
                if (!celda.fecha) return <span key={celda.clave} />;
                const ocupadas = ocupacionPorDia[celda.fecha] ?? 0;
                const activo = celda.fecha === fecha;
                const esHoy = celda.fecha === hoyIso;
                return (
                  <button
                    key={celda.clave}
                    type="button"
                    data-seccion-tour="mini-calendario-dia"
                    onClick={() => setFecha(celda.fecha as string)}
                    aria-label={`${t("calendario.seleccionar-fecha")} ${celda.fecha}`}
                    aria-pressed={activo}
                    className={`flex h-9 flex-col items-center justify-center rounded-lg border text-xs transition ${
                      activo
                        ? "border-lux-turquoise bg-lux-turquoise/20 font-bold text-lux-aqua"
                        : esHoy
                          ? "border-white/30 bg-white/10 font-semibold text-white"
                          : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    {celda.dia}
                    <span
                      className={`mt-0.5 h-1 w-1 rounded-full ${
                        ocupadas > 0 ? "bg-amber-400" : "bg-transparent"
                      }`}
                    />
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-[11px] text-slate-400">
              {t("calendario.dia-activo")}{" "}
              <strong className="text-slate-200">{fechaLarga(fecha, locale)}</strong>
            </p>
          </aside>

          {/* Tarjetas de la flota con las franjas del día seleccionado */}
          <section className="min-w-0 space-y-3">
            {cargando ? (
              <p className="surface rounded-2xl p-6 text-sm text-slate-400">
                {t("flota.cargando-barcos")}
              </p>
            ) : flotaFiltrada.length === 0 ? (
              <p
                data-seccion-tour="calendario-vacio"
                className="surface rounded-2xl p-6 text-center text-sm text-slate-400"
              >
                {t("calendario.sin-barcos")}
              </p>
            ) : (
              <div
                data-seccion-tour="flota-calendario"
                className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
              >
                {flotaFiltrada.map((barco) => (
                  <article
                    key={barco.id}
                    data-seccion-tour="tarjeta-barco-calendario"
                    className="surface card-luxury-hover flex flex-col gap-3 rounded-2xl p-4"
                  >
                    <header className="flex items-center gap-3">
                      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-white/5">
                        {barco.imagenes?.[0] ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={barco.imagenes[0]}
                            alt={`${t("calendario.portada")} ${barco.nombre}`}
                            className="h-full w-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <span className="flex h-full w-full items-center justify-center text-slate-400">
                            <Ship size={18} />
                          </span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-bold text-white">{barco.nombre}</h3>
                        <p className="text-[11px] text-slate-400">
                          {barco.capacidad ?? "—"} {t("calendario.plazas")}
                        </p>
                      </div>
                    </header>

                    <div className="flex flex-wrap gap-1.5">
                      {clavesDia.map((clave) => {
                        const { horas, etiqueta } = formatearClaveFranja(clave);
                        const estilo = estiloSlot(barco.id, clave);
                        const llave = `${barco.id}|${fecha}|${clave}`;
                        return (
                          <button
                            key={clave}
                            type="button"
                            data-seccion-tour={estilo.canal ? "franja-canal-externo" : "franja-dia"}
                            onClick={() => void toggleSlot(barco.id, fecha, clave)}
                            disabled={modoConsulta || trabajando === llave}
                            title={`${horas}${etiqueta ? ` · ${etiqueta}` : ""} — ${estilo.etiqueta}`}
                            aria-label={`${barco.nombre} · ${fecha} · ${horas} — ${estilo.etiqueta}`}
                            className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition disabled:cursor-default ${
                              trabajando === llave ? "animate-pulse" : ""
                            } ${estilo.clases}`}
                          >
                            {trabajando === llave ? "…" : horas}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      data-seccion-tour="ver-detalles-barco"
                      onClick={() => void abrirDetalle(barco)}
                      className="mt-auto inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
                    >
                      {t("calendario.ver-detalles")}
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : (
        <div data-seccion-tour="vista-por-dia" className="space-y-3">
          {/* Rejilla flota × franjas del día (0048) */}
          <div className="surface overflow-x-auto rounded-2xl p-4">
            <div style={{ minWidth: `${200 + clavesDia.length * 104}px` }}>
              <div
                className="grid items-center gap-1 border-b border-white/10 pb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400"
                style={{ gridTemplateColumns: `200px repeat(${clavesDia.length}, minmax(0, 1fr))` }}
              >
                <span>{t("calendario.flota")}</span>
                {clavesDia.map((clave) => {
                  const { horas } = formatearClaveFranja(clave);
                  return (
                    <span key={clave} className="text-center">
                      {horas}
                    </span>
                  );
                })}
              </div>

              {cargando ? (
                <p className="py-6 text-center text-sm text-slate-400">
                  {t("flota.cargando-barcos")}
                </p>
              ) : flotaFiltrada.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-400">
                  {t("calendario.sin-barcos")}
                </p>
              ) : (
                flotaFiltrada.map((barco) => (
                  <div
                    key={barco.id}
                    data-seccion-tour="fila-barco-dia"
                    className="grid items-center gap-1 border-b border-white/5 py-1.5 last:border-b-0"
                    style={{ gridTemplateColumns: `200px repeat(${clavesDia.length}, minmax(0, 1fr))` }}
                  >
                    <div className="flex min-w-0 items-center gap-2 pr-2">
                      <Ship size={14} className="shrink-0 text-slate-400" />
                      <button
                        type="button"
                        onClick={() => void abrirDetalle(barco)}
                        title={`${t("calendario.ver-detalles-de")} ${barco.nombre}`}
                        className="truncate text-left text-xs font-semibold text-white transition hover:text-lux-aqua"
                      >
                        {barco.nombre}
                      </button>
                    </div>
                    {clavesDia.map((clave) => {
                      const estilo = estiloSlot(barco.id, clave);
                      const llave = `${barco.id}|${fecha}|${clave}`;
                      const ocupada = trabajando === llave;
                      const texto = ocupada
                        ? "…"
                        : estilo.canal
                          ? estilo.canal.plataforma.slice(0, 9)
                          : estilo.disponible
                            ? "+"
                            : estilo.etiqueta;
                      return (
                        <button
                          key={clave}
                          type="button"
                          data-seccion-tour={estilo.canal ? "franja-canal-externo" : "franja-dia"}
                          onClick={() => void toggleSlot(barco.id, fecha, clave)}
                          disabled={modoConsulta || ocupada}
                          title={`${barco.nombre} · ${clave} — ${estilo.etiqueta}`}
                          aria-label={`${barco.nombre} · ${fecha} · ${clave} — ${estilo.etiqueta}`}
                          className={`h-9 truncate rounded-lg border px-1 text-[10px] font-semibold transition disabled:cursor-default ${
                            ocupada ? "animate-pulse" : ""
                          } ${modoConsulta ? "" : "hover:brightness-110"} ${estilo.clases}`}
                        >
                          {texto}
                        </button>
                      );
                    })}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Reservas de canales externos que pisan el día seleccionado */}
          <div data-seccion-tour="externas-dia" className="surface rounded-2xl p-4">
            <h3 className="mb-2 text-sm font-semibold text-white">{t("calendario.externas-titulo")}</h3>
            {externasDelDia.length === 0 ? (
              <p className="text-xs text-slate-400">
                {t("calendario.externas-vacio")}
              </p>
            ) : (
              <ul className="space-y-2">
                {externasDelDia.map((externa) => {
                  const barco = boats.find((item) => item.id === externa.barco_id);
                  return (
                    <li
                      key={externa.id}
                      data-seccion-tour="fila-externa-dia"
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs"
                    >
                      <span className="font-semibold text-amber-200">
                        {externa.plataforma} · {barco?.nombre ?? t("calendario.barco-no-disponible")}
                      </span>
                      <span className="text-slate-300">
                        {externa.cliente_nombre ?? externa.resumen ?? t("calendario.externa-generica")}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {externa.fecha_inicio} → {externa.fecha_fin}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Leyenda de estados de las franjas */}
      <div
        data-seccion-tour="leyenda-calendario"
        className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-[11px] font-semibold text-slate-300"
      >
        {LEYENDA_ESTADOS.map((item) => (
          <span key={item.texto} className="inline-flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-full border ${item.clases}`} />
            {t(item.texto)}
          </span>
        ))}
        <span className="ml-auto hidden text-[11px] font-normal text-slate-400 sm:inline">
          {modoConsulta ? t("calendario.leyenda-consulta") : t("calendario.leyenda-pista")}
        </span>
      </div>

      {/* Modal rápido de detalle del barco (0048) */}
      {detalleBarco && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-lux-navy/60 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-label={`${t("calendario.detalles-de")} ${detalleBarco.nombre}`}
          onClick={() => setDetalleBarco(null)}
        >
          <div
            data-seccion-tour="modal-detalle-barco"
            className="surface flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl shadow-2xl"
            onClick={(evento) => evento.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-900/8 p-4">
              <div className="min-w-0">
                <h2 className="truncate font-display text-lg font-semibold text-white">
                  {detalleBarco.nombre}
                </h2>
                <p className="text-xs text-slate-400">
                  {detalleBarco.capacidad ?? "—"} {t("calendario.plazas")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetalleBarco(null)}
                aria-label={t("calendario.cerrar-detalle")}
                className="rounded-lg border border-white/15 bg-white/5 p-2 text-slate-300 transition hover:bg-white/10"
              >
                <X size={16} />
              </button>
            </div>

            <div className="custom-scrollbar space-y-4 overflow-y-auto p-4">
              {detalleBarco.imagenes && detalleBarco.imagenes.length > 0 && (
                <div data-seccion-tour="fotos-barco-detalle" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {detalleBarco.imagenes.slice(0, 6).map((url, indice) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={`${url}-${indice}`}
                      src={url}
                      alt={`${detalleBarco.nombre} ${indice + 1}`}
                      className="h-24 w-full rounded-xl border border-white/10 object-cover"
                      loading="lazy"
                    />
                  ))}
                </div>
              )}

              {/* Ficha técnica de solo lectura (0048) */}
              <div
                data-seccion-tour="resumen-ficha-barco"
                className="rounded-xl border border-white/10 bg-white/5 p-3"
              >
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-sky-200/70">
                  {t("calendario.ficha-tecnica")}
                </p>
                {filasFicha.length === 0 && fichaDetalle.amenidades.length === 0 ? (
                  <p className="text-xs text-slate-400">{t("calendario.sin-ficha")}</p>
                ) : (
                  <>
                    {filasFicha.length > 0 && (
                      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
                        {filasFicha.map((fila) => (
                          <div key={fila.etiqueta} className="min-w-0">
                            <dt className="text-[10px] uppercase tracking-wider text-slate-400">
                              {fila.etiqueta}
                            </dt>
                            <dd className="truncate font-semibold text-slate-200">{fila.valor}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                    {fichaDetalle.amenidades.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {fichaDetalle.amenidades.map((amenidad) => (
                          <span
                            key={amenidad}
                            className="rounded-full border border-lux-turquoise/30 bg-lux-turquoise/10 px-2 py-0.5 text-[10px] font-semibold text-lux-aqua"
                          >
                            {amenidad}
                          </span>
                        ))}
                      </div>
                    )}
                  </>
                )}

                {fichaDetalle.rutas_combustible.length > 0 && (
                  <div className="mt-3">
                    <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-200/70">
                      {t("calendario.rutas-combustible")}
                    </p>
                    <ul className="space-y-1 text-xs">
                      {fichaDetalle.rutas_combustible.map((ruta) => (
                        <li
                          key={ruta.ruta}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5"
                        >
                          <span className="font-semibold text-slate-200">{ruta.ruta}</span>
                          <span className="text-[11px] text-slate-400">
                            {ruta.millas !== null ? `${ruta.millas} mn` : ""}
                            {ruta.millas !== null && ruta.litros !== null ? " · " : ""}
                            {ruta.litros !== null ? `${ruta.litros} L` : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {(fichaDetalle.incluye.length > 0 || fichaDetalle.no_incluye.length > 0) && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {fichaDetalle.incluye.length > 0 && (
                    <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3">
                      <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-emerald-600">
                        {t("calendario.incluye")}
                      </p>
                      <ul className="list-inside list-disc space-y-0.5 text-xs text-slate-200">
                        {fichaDetalle.incluye.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {fichaDetalle.no_incluye.length > 0 && (
                    <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-3">
                      <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-rose-600">
                        {t("calendario.no-incluye")}
                      </p>
                      <ul className="list-inside list-disc space-y-0.5 text-xs text-slate-200">
                        {fichaDetalle.no_incluye.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {/* Tarifas por duración del barco */}
              <div
                data-seccion-tour="tarifas-barco-detalle"
                className="rounded-xl border border-white/10 bg-white/5 p-3"
              >
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-sky-200/70">
                  {t("calendario.tarifas-barco")}
                </p>
                {tarifasBarco.length === 0 ? (
                  <p className="text-xs text-slate-400">{t("calendario.sin-tarifas")}</p>
                ) : (
                  <ul className="space-y-1.5 text-xs">
                    {tarifasBarco.map((tarifa) => (
                      <li
                        key={tarifa.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5"
                      >
                        <span className="font-semibold text-slate-200">
                          {tarifa.duracion_horas} h{tarifa.route ? ` · ${tarifa.route}` : ""}
                        </span>
                        <span className="text-slate-300">
                          {tarifa.price} €
                          {tarifa.discount_pct ? ` · -${tarifa.discount_pct} %` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* CTA: preparar propuesta para este barco en la fecha activa */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-lux-turquoise/30 bg-lux-turquoise/10 p-3">
                <p className="text-xs text-slate-300">
                  {t("calendario.cta-propuesta-texto")}{" "}
                  <strong className="text-white">{fecha}</strong>.
                </p>
                <Link
                  href="/dashboard/proposals"
                  data-seccion-tour="cta-propuesta-barco"
                  className="inline-flex items-center gap-2 rounded-xl border border-lux-turquoise/40 bg-lux-turquoise/15 px-3 py-2 text-xs font-semibold text-white transition hover:bg-lux-turquoise/25"
                >
                  {t("calendario.crear-propuesta")}
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}