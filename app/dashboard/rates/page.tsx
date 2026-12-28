"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { createClient } from "@/utils/client";
import type { Database } from "@/utils/database.types";
import { toast } from "sonner";
import { Plus, Trash2, Tag, Calendar, MapPin, ChevronDown, LoaderCircle, Save } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { listarFranjasCatalogo, listarMisFranjas } from "@/app/actions/franjas";
import { actualizarTarifa } from "@/app/actions/tarifas";
import { duracionHorasFranja, type FranjaHoraria } from "@/utils/franjas";
import { calculateFinalPrice } from "@/utils/pricing";
import PageHeaderNautico from "../components/PageHeaderNautico";
import { StaggerGrid, StaggerItem } from "../components/MotionPrimitives";

type Row<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];

type Boat = Pick<Row<"barcos">, "id" | "nombre">;
type Season = Pick<Row<"temporadas">, "id" | "name" | "start_date" | "end_date">;
type Rate = Row<"tarifas"> & {
  barcos: { nombre: string } | null;
  temporadas: { name: string } | null;
};

/** Borrador editable de una tarifa: los tres campos se recalculan entre sí. */
type DraftTarifa = { precioBase: string; descuento: string; precioFinal: string };

/** Tarifas de un barco agrupadas en su tarjeta desplegable. */
type GrupoBarco = { barcoId: string; nombre: string; tarifas: Rate[] };

const ROUTES = ["Estándar", "Es Vedra", "Formentera", "Ruta Norte"];

/** Solo existen dos temporadas: Alta (rojo) y Baja (verde). */
const ESTILO_TEMPORADA: Record<string, string> = {
  Alta: "bg-red-500/10 text-red-400 border-red-500/20",
  Baja: "bg-green-500/10 text-green-400 border-green-500/20",
};
const ESTILO_TEMPORADA_NEUTRO = "bg-slate-500/10 text-slate-300 border-slate-500/20";
const ORDEN_TEMPORADA: Record<string, number> = { Baja: 0, Alta: 1 };

function estiloTemporada(nombre: string | null | undefined): string {
  return ESTILO_TEMPORADA[nombre ?? ""] ?? ESTILO_TEMPORADA_NEUTRO;
}

function redondear2(valor: number): number {
  return Math.round(valor * 100) / 100;
}

function aNumero(texto: string): number {
  const numero = Number(texto.replace(",", "."));
  return Number.isFinite(numero) ? numero : 0;
}

function formatearNumero(valor: number): string {
  return String(redondear2(valor));
}

function draftBase(rate: Rate): DraftTarifa {
  const precio = Number(rate.price);
  const descuento = Number(rate.discount_pct ?? 0);
  return {
    precioBase: formatearNumero(precio),
    descuento: formatearNumero(descuento),
    precioFinal: formatearNumero(calculateFinalPrice(precio, descuento)),
  };
}

export default function RatesPage() {
  const [rates, setRates] = useState<Rate[]>([]);
  const [boats, setBoats] = useState<Boat[]>([]);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [franjas, setFranjas] = useState<FranjaHoraria[]>([]);
  const [catalogo, setCatalogo] = useState<FranjaHoraria[]>([]);
  const [loading, setLoading] = useState(true);

  // Tarjeta de barco desplegada (acordeón) y borradores de edición inline.
  const [barcoAbierto, setBarcoAbierto] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, DraftTarifa>>({});
  const [guardandoId, setGuardandoId] = useState<string | null>(null);

  // Estado para el Modal de Tarifas
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedBoat, setSelectedBoat] = useState("");
  const [selectedSeason, setSelectedSeason] = useState("");
  const [duration, setDuration] = useState("3.5");
  const [route, setRoute] = useState("Estándar");
  const [price, setPrice] = useState("");
  const [discount, setDiscount] = useState("0");
  const [saving, setSaving] = useState(false);

  // Estado para el Modal de Temporadas
  const [isSeasonModalOpen, setIsSeasonModalOpen] = useState(false);
  const [seasonName, setSeasonName] = useState("");
  const [seasonStart, setSeasonStart] = useState("");
  const [seasonEnd, setSeasonEnd] = useState("");
  const [editingSeasonId, setEditingSeasonId] = useState<string | null>(null);

  const supabase = useMemo(() => createClient(), []);

  const fetchData = useCallback(async () => {
    const [ratesRes, boatsRes, seasonsRes, propiasRes, catalogoRes] = await Promise.all([
      supabase.from("tarifas").select(`*, barcos (nombre), temporadas (name)`).order("created_at", { ascending: false }),
      supabase.from("barcos").select("id, nombre").eq("activo", true),
      supabase.from("temporadas").select("id, name, start_date, end_date"),
      listarMisFranjas(),
      listarFranjasCatalogo()
    ]);

    if (ratesRes.data) setRates(ratesRes.data);
    if (boatsRes.data) setBoats(boatsRes.data);
    if (seasonsRes.data) setSeasons(seasonsRes.data);
    if (propiasRes.ok) setFranjas(propiasRes.data);
    if (catalogoRes.ok) setCatalogo(catalogoRes.data);
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    let active = true;
    const load = async () => { if (active) await fetchData(); };
    setTimeout(load, 0);
    return () => { active = false; };
  }, [fetchData]);

  // Duraciones y puertos reales del armador (catálogo y valores históricos como
  // respaldo) para que las tarifas casen con sus franjas horarias.
  const duraciones = useMemo(() => {
    const valores = new Set<number>([3.5, 7]);
    [...franjas, ...catalogo].forEach((franja) => {
      const horas = duracionHorasFranja(franja.horaInicio, franja.horaFin);
      if (horas > 0) valores.add(horas);
    });
    return Array.from(valores).sort((a, b) => a - b);
  }, [franjas, catalogo]);

  const rutas = useMemo(() => {
    const valores = new Set<string>(ROUTES);
    [...franjas, ...catalogo].forEach((franja) => {
      if (franja.puerto) valores.add(franja.puerto);
    });
    return Array.from(valores);
  }, [franjas, catalogo]);

  /** Tarifas agrupadas en una tarjeta por barco, ordenadas temporada → duración → ruta. */
  const grupos = useMemo<GrupoBarco[]>(() => {
    const porBarco = new Map<string, GrupoBarco>();

    rates.forEach((rate) => {
      if (!rate.barco_id) return;
      const existente = porBarco.get(rate.barco_id);
      if (existente) {
        existente.tarifas.push(rate);
        return;
      }
      porBarco.set(rate.barco_id, {
        barcoId: rate.barco_id,
        nombre: rate.barcos?.nombre ?? "Barco sin nombre",
        tarifas: [rate],
      });
    });

    return Array.from(porBarco.values())
      .map((grupo) => ({
        ...grupo,
        tarifas: [...grupo.tarifas].sort((a, b) => {
          const temporadaA = ORDEN_TEMPORADA[a.temporadas?.name ?? ""] ?? 2;
          const temporadaB = ORDEN_TEMPORADA[b.temporadas?.name ?? ""] ?? 2;
          if (temporadaA !== temporadaB) return temporadaA - temporadaB;
          const duracion = Number(a.duracion_horas) - Number(b.duracion_horas);
          if (duracion !== 0) return duracion;
          return (a.route || "Estándar").localeCompare(b.route || "Estándar", "es");
        }),
      }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }, [rates]);

  const totalTarifas = rates.length;

  const draftDe = useCallback(
    (rate: Rate): DraftTarifa => drafts[rate.id] ?? draftBase(rate),
    [drafts]
  );

  const fijarDraft = (rate: Rate, cambios: Partial<DraftTarifa>) => {
    setDrafts((previos) => ({
      ...previos,
      [rate.id]: { ...(previos[rate.id] ?? draftBase(rate)), ...cambios },
    }));
  };

  const limpiarDraft = (tarifaId: string) => {
    setDrafts((previos) => {
      const siguiente = { ...previos };
      delete siguiente[tarifaId];
      return siguiente;
    });
  };

  const alternarBarco = (barcoId: string) => {
    setBarcoAbierto((previo) => (previo === barcoId ? null : barcoId));
  };

  /** Precio base → recalcula el precio final con el descuento actual. */
  const cambiarPrecioBase = (rate: Rate, valor: string) => {
    const base = aNumero(valor);
    const descuento = Math.min(100, Math.max(0, aNumero(draftDe(rate).descuento)));
    fijarDraft(rate, {
      precioBase: valor,
      precioFinal: formatearNumero(calculateFinalPrice(base, descuento)),
    });
  };

  /** Descuento (%) → recalcula el precio final. */
  const cambiarDescuento = (rate: Rate, valor: string) => {
    const descuento = Math.min(100, Math.max(0, aNumero(valor)));
    const base = aNumero(draftDe(rate).precioBase);
    fijarDraft(rate, {
      descuento: valor,
      precioFinal: formatearNumero(calculateFinalPrice(base, descuento)),
    });
  };

  /** Precio final → recalcula el descuento (%) necesario. */
  const cambiarPrecioFinal = (rate: Rate, valor: string) => {
    const base = aNumero(draftDe(rate).precioBase);
    const final = aNumero(valor);
    const descuento =
      base > 0 ? Math.min(100, Math.max(0, redondear2(((base - final) / base) * 100))) : 0;
    fijarDraft(rate, {
      precioFinal: valor,
      descuento: formatearNumero(descuento),
    });
  };

  const guardarTarifa = async (rate: Rate) => {
    const draft = draftDe(rate);
    setGuardandoId(rate.id);
    const resultado = await actualizarTarifa({
      tarifaId: rate.id,
      precioBase: aNumero(draft.precioBase),
      descuento: aNumero(draft.descuento),
      precioFinal: aNumero(draft.precioFinal),
    });
    setGuardandoId(null);

    if (!resultado.ok) {
      toast.error(resultado.error);
      return;
    }

    const guardada = resultado.data;
    setRates((previas) =>
      previas.map((fila) =>
        fila.id === rate.id
          ? { ...fila, price: guardada.precioBase, discount_pct: guardada.descuento }
          : fila
      )
    );
    limpiarDraft(rate.id);
    toast.success("Tarifa actualizada");
  };

  /** En `temporadas` solo existen Alta y Baja: se editan sus fechas, no se crean ni borran. */
  const handleSaveSeason = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSeasonId) return;
    if (!seasonStart || !seasonEnd) { toast.warning("Selecciona las fechas"); return; }

    const { error } = await supabase
      .from("temporadas")
      .update({ start_date: seasonStart, end_date: seasonEnd })
      .eq("id", editingSeasonId);

    if (error) toast.error("Error: " + error.message);
    else {
      setIsSeasonModalOpen(false);
      await fetchData();
      toast.success("Temporada guardada");
    }
  };

  const openSeasonEdit = (season: Season) => {
    setEditingSeasonId(season.id);
    setSeasonName(season.name);
    setSeasonStart(season.start_date || "");
    setSeasonEnd(season.end_date || "");
    setIsSeasonModalOpen(true);
  };

  const handleAddRate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);

    const { error } = await supabase.from("tarifas").upsert([{
      barco_id: selectedBoat, temporada_id: selectedSeason, duracion_horas: Number(duration),
      route: route, price: Number(price), discount_pct: Number(discount)
    }], { onConflict: 'barco_id, temporada_id, duracion_horas, route' });

    if (error) toast.error("Error: " + error.message);
    else {
      setIsModalOpen(false);
      setPrice(""); setDiscount("0");
      await fetchData();
      toast.success("Tarifa guardada");
    }
    setSaving(false);
  };

  const handleDeleteRate = async (id: string) => {
    if (!window.confirm("¿Eliminar esta tarifa?")) return;
    const { error } = await supabase.from("tarifas").delete().eq("id", id);
    if (error) { toast.error("Error: " + error.message); return; }
    limpiarDraft(id);
    await fetchData();
    toast.success("Tarifa eliminada");
  };

  return (
    <div className="space-y-8 relative">
      
      {/* SECCIÓN 1: CONFIGURACIÓN DE TEMPORADAS */}
      <div>
        <div className="flex justify-between items-center mb-4">
          <div>
            <PageHeaderNautico
              eyebrow="Tarifas y temporadas"
              titulo="Temporadas"
              subtitulo="Solo Alta y Baja: ajusta las fechas de cada temporada (se repiten cada año) y edita los precios de cada barco."
              icono={Tag}
              compacto
            />
          </div>
        </div>
        
        <div data-seccion-tour="temporadas">
        <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {seasons.map(season => (
            <StaggerItem key={season.id} className="h-full">
            <motion.div 
              onClick={() => openSeasonEdit(season)}
              className="card-luxury card-luxury-hover p-5 rounded-xl cursor-pointer group h-full"
            >
              <div className="flex justify-between items-center mb-3">
                <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold border ${estiloTemporada(season.name)}`}>
                  <Tag size={12} /> {season.name}
                </span>
                <span className="text-xs text-blue-400 opacity-0 group-hover:opacity-100 transition-opacity">Editar ✏️</span>
              </div>
              <div className="flex items-center gap-2 text-sm text-slate-300">
                <Calendar size={14} className="text-slate-500" />
                <span>{season.start_date ? new Date(season.start_date).toLocaleDateString() : '—'}</span>
                <span className="text-slate-600">→</span>
                <span>{season.end_date ? new Date(season.end_date).toLocaleDateString() : '—'}</span>
              </div>
            </motion.div>
            </StaggerItem>
          ))}
        </StaggerGrid>
        </div>
      </div>

      {/* SECCIÓN 2: TARIFAS POR BARCO */}
      <div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
          <div>
            <h2 className="text-2xl font-bold text-white tracking-tight">Tarifas por Barco</h2>
            <p className="text-slate-400 mt-1">
              Una tarjeta por barco con sus precios por temporada, duración y puerto. Despliega el barco para editar precio base, descuento o precio final en la propia fila.
            </p>
          </div>
          <button data-seccion-tour="nueva-tarifa" onClick={() => setIsModalOpen(true)} className="btn-lux shrink-0">
            <Plus size={18} /> Nueva Tarifa
          </button>
        </div>

        <div data-seccion-tour="tarifas-barco" className="space-y-3 min-w-0">
          {loading ? (
            <div className="surface lux-elevated rounded-2xl px-6 py-8 text-center text-slate-400">
              Cargando tarifas...
            </div>
          ) : grupos.length === 0 ? (
            <div className="surface lux-elevated rounded-2xl px-6 py-8 text-center text-slate-400">
              No hay tarifas configuradas.
            </div>
          ) : (
            <>
              <p className="text-xs text-slate-500">
                {grupos.length} barco{grupos.length === 1 ? "" : "s"} · {totalTarifas} tarifa{totalTarifas === 1 ? "" : "s"} configuradas
              </p>
              <AnimatePresence initial={false}>
                {grupos.map((grupo) => {
                  const abierto = barcoAbierto === grupo.barcoId;
                  return (
                    <motion.div
                      key={grupo.barcoId}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      className="surface lux-elevated rounded-2xl min-w-0 overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => alternarBarco(grupo.barcoId)}
                        aria-expanded={abierto}
                        data-tour-abrir-barco={abierto ? undefined : "true"}
                        className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-white/5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-base font-semibold text-white">{grupo.nombre}</p>
                          <p className="mt-0.5 text-xs text-slate-400">
                            {grupo.tarifas.length} tarifa{grupo.tarifas.length === 1 ? "" : "s"} · Alta y Baja
                          </p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="inline-flex items-center gap-1 rounded-md border border-blue-500/20 bg-blue-500/10 px-2.5 py-1 text-xs font-bold text-blue-300">
                            <Tag size={12} /> {grupo.tarifas.length}
                          </span>
                          <ChevronDown
                            size={18}
                            className={`text-slate-400 transition-transform duration-200 ${abierto ? "rotate-180" : ""}`}
                          />
                        </div>
                      </button>

                      <AnimatePresence initial={false}>
                        {abierto && (
                          <motion.div
                            key="filas"
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: "auto", opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.2 }}
                            className="overflow-hidden border-t border-white/5"
                          >
                            <div className="overflow-x-auto">
                              <table className="w-full min-w-[860px] border-collapse text-left align-middle">
                                <thead>
                                  <tr className="bg-slate-50 text-sm text-slate-500 border-b border-slate-900/8">
                                    <th className="px-4 py-3 font-medium">Temporada</th>
                                    <th className="px-4 py-3 font-medium">Duración</th>
                                    <th className="px-4 py-3 font-medium">Ruta</th>
                                    <th className="px-4 py-3 font-medium">Precio Base (€)</th>
                                    <th className="px-4 py-3 font-medium">Descuento (%)</th>
                                    <th className="px-4 py-3 font-medium">Precio Final (€)</th>
                                    <th className="px-4 py-3 font-medium text-right">Acciones</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-white/5">
                                  {grupo.tarifas.map((rate, indice) => {
                                    const draft = draftDe(rate);
                                    const guardando = guardandoId === rate.id;
                                    const precioGuardado = Number(rate.price);
                                    const descuentoGuardado = Number(rate.discount_pct ?? 0);
                                    const finalGuardado = redondear2(
                                      calculateFinalPrice(precioGuardado, descuentoGuardado)
                                    );
                                    const sinCambios =
                                      redondear2(aNumero(draft.precioBase)) === redondear2(precioGuardado) &&
                                      redondear2(aNumero(draft.descuento)) === redondear2(descuentoGuardado) &&
                                      redondear2(aNumero(draft.precioFinal)) === finalGuardado;
                                    const esFilaGuia = indice === 0 && grupo.barcoId === grupos[0]?.barcoId;
                                    const etiquetaFila = `${grupo.nombre} ${rate.temporadas?.name ?? ""}`.trim();

                                    return (
                                      <tr key={rate.id} className="transition-colors hover:bg-white/[0.03]">
                                        <td className="px-4 py-3">
                                          <span className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-bold ${estiloTemporada(rate.temporadas?.name)}`}>
                                            <Tag size={12} /> {rate.temporadas?.name ?? "—"}
                                          </span>
                                        </td>
                                        <td className="px-4 py-3 whitespace-nowrap text-slate-300">
                                          {Number(rate.duracion_horas)}h
                                        </td>
                                        <td className="px-4 py-3">
                                          <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs text-slate-400">
                                            <MapPin size={12} /> {rate.route || "Estándar"}
                                          </span>
                                        </td>
                                        <td className="px-4 py-3">
                                          <input
                                            type="number"
                                            inputMode="decimal"
                                            min="0"
                                            step="0.01"
                                            value={draft.precioBase}
                                            onChange={(e) => cambiarPrecioBase(rate, e.target.value)}
                                            aria-label={`Precio base de ${etiquetaFila}`}
                                            className="w-28 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-sm text-slate-200 transition-colors focus:border-blue-500 focus:outline-none"
                                          />
                                        </td>
                                        <td className="px-4 py-3">
                                          <input
                                            type="number"
                                            inputMode="decimal"
                                            min="0"
                                            max="100"
                                            step="0.1"
                                            value={draft.descuento}
                                            onChange={(e) => cambiarDescuento(rate, e.target.value)}
                                            aria-label={`Descuento de ${etiquetaFila}`}
                                            className="w-20 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-sm text-orange-300 transition-colors focus:border-blue-500 focus:outline-none"
                                          />
                                        </td>
                                        <td className="px-4 py-3" data-seccion-tour={esFilaGuia ? "editar-tarifa-inline" : undefined}>
                                          <input
                                            type="number"
                                            inputMode="decimal"
                                            min="0"
                                            step="0.01"
                                            value={draft.precioFinal}
                                            onChange={(e) => cambiarPrecioFinal(rate, e.target.value)}
                                            aria-label={`Precio final de ${etiquetaFila}`}
                                            className="w-28 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-2.5 py-1.5 text-sm font-semibold text-emerald-300 transition-colors focus:border-emerald-400 focus:outline-none"
                                          />
                                        </td>
                                        <td className="px-4 py-3 text-right">
                                          <div className="inline-flex items-center gap-2">
                                            <button
                                              type="button"
                                              onClick={() => guardarTarifa(rate)}
                                              disabled={guardando || sinCambios}
                                              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
                                            >
                                              {guardando ? <LoaderCircle size={14} className="animate-spin" /> : <Save size={14} />}
                                              Guardar
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => handleDeleteRate(rate.id)}
                                              aria-label="Eliminar tarifa"
                                              className="rounded-md p-2 text-slate-500 transition-colors hover:bg-red-500/10 hover:text-red-400"
                                            >
                                              <Trash2 size={16} />
                                            </button>
                                          </div>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </>
          )}
        </div>
      </div>

      {/* MODAL TEMPORADAS */}
      {isSeasonModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="bg-[#1e293b]/90 backdrop-blur-2xl rounded-2xl border border-white/10 shadow-2xl w-full max-w-md overflow-hidden flex flex-col">
            <div className="flex justify-between items-center p-6 border-b border-white/10 shrink-0">
              <h2 className="text-xl font-bold text-white">Editar fechas de temporada</h2>
              <button onClick={() => setIsSeasonModalOpen(false)} className="text-slate-400 hover:text-white transition-colors">&times;</button>
            </div>
            <form onSubmit={handleSaveSeason} className="p-6 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">Nombre de la Temporada</label>
                <input type="text" required value={seasonName} readOnly className="w-full bg-white/5 text-slate-400 px-4 py-2.5 rounded-lg border border-white/10 cursor-not-allowed" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">Fecha Inicio</label>
                  <input type="date" required value={seasonStart} onChange={(e) => setSeasonStart(e.target.value)} className="w-full bg-white/5 text-white px-4 py-2.5 rounded-lg border border-white/10 focus:outline-none focus:border-blue-500 transition-colors" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">Fecha Fin</label>
                  <input type="date" required value={seasonEnd} onChange={(e) => setSeasonEnd(e.target.value)} className="w-full bg-white/5 text-white px-4 py-2.5 rounded-lg border border-white/10 focus:outline-none focus:border-blue-500 transition-colors" />
                </div>
              </div>
              <p className="text-xs text-slate-500">
                Solo hay dos temporadas: Alta (1 de junio → 30 de septiembre) y Baja (1 de octubre → 31 de mayo). El cálculo compara día y mes, así que el rango se repite cada año.
              </p>
              <div className="pt-4 flex flex-col sm:flex-row gap-3 shrink-0">
                <button type="button" onClick={() => setIsSeasonModalOpen(false)} className="btn-lux-ghost order-2 flex-1 sm:order-1">Cancelar</button>
                <button type="submit" className="btn-lux order-1 flex-1 sm:order-2">Guardar Periodo</button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* MODAL NUEVA TARIFA */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="bg-[#1e293b]/90 backdrop-blur-2xl rounded-2xl border border-white/10 shadow-2xl w-full max-w-md overflow-hidden flex flex-col">
            <div className="flex justify-between items-center p-6 border-b border-white/10 shrink-0">
              <h2 className="text-xl font-bold text-white">Nueva Tarifa</h2>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-white transition-colors">&times;</button>
            </div>
            <form onSubmit={handleAddRate} className="p-6 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">Barco</label>
                <select required value={selectedBoat} onChange={(e) => setSelectedBoat(e.target.value)} className="w-full bg-white/5 text-white px-4 py-2.5 rounded-lg border border-white/10 focus:outline-none focus:border-blue-500 transition-colors">
                  <option value="">Selecciona un barco...</option>
                  {boats.map(b => <option key={b.id} value={b.id} className="bg-slate-800">{b.nombre}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">Temporada</label>
                <select required value={selectedSeason} onChange={(e) => setSelectedSeason(e.target.value)} className="w-full bg-white/5 text-white px-4 py-2.5 rounded-lg border border-white/10 focus:outline-none focus:border-blue-500 transition-colors">
                  <option value="">Selecciona temporada...</option>
                  {seasons.map(s => <option key={s.id} value={s.id} className="bg-slate-800">{s.name}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">Duración</label>
                  <select value={duration} onChange={(e) => setDuration(e.target.value)} className="w-full bg-white/5 text-white px-4 py-2.5 rounded-lg border border-white/10 focus:outline-none focus:border-blue-500 transition-colors">
                    {duraciones.map((horas) => (
                      <option key={horas} value={String(horas)} className="bg-slate-800">{horas} Horas</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">Ruta</label>
                  <select value={route} onChange={(e) => setRoute(e.target.value)} className="w-full bg-white/5 text-white px-4 py-2.5 rounded-lg border border-white/10 focus:outline-none focus:border-blue-500 transition-colors">
                    {rutas.map(r => <option key={r} value={r} className="bg-slate-800">{r}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">Precio Base (€)</label>
                  <input type="number" required min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} className="w-full bg-white/5 text-white px-4 py-2.5 rounded-lg border border-white/10 focus:outline-none focus:border-blue-500 transition-colors" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">Descuento (%)</label>
                  <input type="number" min="0" max="100" step="0.1" value={discount} onChange={(e) => setDiscount(e.target.value)} className="w-full bg-white/5 text-white px-4 py-2.5 rounded-lg border border-white/10 focus:outline-none focus:border-blue-500 transition-colors" />
                </div>
              </div>
              <div className="pt-4 flex flex-col sm:flex-row gap-3 shrink-0">
                <button type="button" onClick={() => setIsModalOpen(false)} className="btn-lux-ghost order-2 flex-1 sm:order-1">Cancelar</button>
                <button type="submit" disabled={saving} className="btn-lux order-1 flex-1 sm:order-2">
                  {saving ? "Guardando..." : "Guardar Tarifa"}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </div>
  );
}