"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { createClient } from "@/utils/client";
import { actualizarClienteCRM, crearCliente } from "@/app/actions/registros";
import {
  PREFIJOS_TELEFONO,
  PREFIJO_TELEFONO_POR_DEFECTO,
  componerTelefono,
  separarTelefono,
  type PrefijoTelefono,
} from "@/utils/telefonos";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import {
  AlertTriangle,
  CalendarDays,
  History,
  Pencil,
  Repeat,
  Ship,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import PageHeaderNautico from "../components/PageHeaderNautico";
import { useIdioma } from "../components/IdiomaProvider";
import { AnimatedRow, AnimatedTableBody } from "../components/MotionPrimitives";
import {
  ETIQUETA_RESOLUCION_INCIDENCIA,
  ETIQUETA_TIPO_INCIDENCIA,
  type ResolucionIncidencia,
  type TipoIncidencia,
} from "@/utils/incidencias";
import {
  PROVENIENCIAS,
  provenienciaLegible,
  requiereDetalleProveniencia,
  type Proveniencia,
} from "@/utils/proveniencia";
import { obtenerAccesoVisibilidadFlota } from "@/app/actions/sesion";
import { mapaNombresEmpresas } from "@/utils/origen-flota";
import type { AccesoVisibilidadFlota } from "@/utils/sesion";
import { agenteDeNotas, resolverAgente, type AgenteResuelto } from "@/utils/agente";
import AgenteBadge from "../components/AgenteBadge";
import OrigenFlotaBadge from "../components/OrigenFlotaBadge";

type Client = {
  id: string;
  nombre: string;
  apellidos: string;
  email: string | null;
  phone: string | null;
  proveniencia: string | null;
  proveniencia_detalle: string | null;
  referido_por: string | null;
  /** 0049: agencia dueña del cliente (null = cartera propia/directa). */
  agencia_propietaria_id: string | null;
};

type ReservaCliente = {
  id: string;
  cliente_id: string | null;
  fecha: string;
  clave_franja: string;
  status: string | null;
  barco_id: string | null;
  total_price: number;
  /** 0059: reserva del archivo histórico (importador PDF). */
  es_historica: boolean;
  moneda: string;
  /** Notas del importador: de aquí sale el campo `agente` del histórico. */
  notas_especiales: string | null;
  notas_migracion: string | null;
  /** 0049: propuesta de origen, para saber qué agencia la trajo. */
  propuestas: { agencia_id: string | null } | null;
};

type IncidenciaCliente = {
  id: string;
  cliente_id: string | null;
  reservation_id: string | null;
  tipo: string;
  resolucion: string;
  description: string | null;
  created_at: string | null;
  es_fuerza_mayor: boolean;
};

type Barco = { id: string; nombre: string };

/** Columnas de `reservas` que pinta el historial del cliente. */
const COLUMNAS_RESERVA =
  "id, cliente_id, fecha, clave_franja, status, barco_id, total_price, es_historica, moneda, notas_especiales, notas_migracion, propuestas (agencia_id)";

/** PostgREST corta en 1.000 filas por respuesta. */
const LOTE_RESERVAS = 1000;

/** Cartera directa: valor por defecto mientras no hay agente resuelto. */
const AGENTE_DIRECTO: AgenteResuelto = { origen: "directo", nombre: null };

/**
 * 0061 · Descarga el historial completo de los clientes visibles.
 *
 * Un `.in("cliente_id", ids)` con toda la cartera (1.400+ ids) supera la
 * longitud máxima de URL de PostgREST: la consulta fallaba y el historial
 * salía vacío. Además PostgREST corta en 1.000 filas. Se pagina por bloques con
 * `range` y se filtra en memoria, incluidas las reservas históricas
 * (`es_historica = true`), que antes quedaban fuera del historial.
 */
async function descargarReservasDeClientes(
  supabase: ReturnType<typeof createClient>,
  idsClientes: Set<string>
): Promise<{ reservas: ReservaCliente[]; error: string | null }> {
  const filas: ReservaCliente[] = [];

  for (let desde = 0; ; desde += LOTE_RESERVAS) {
    const { data, error } = await supabase
      .from("reservas")
      .select(COLUMNAS_RESERVA)
      .not("cliente_id", "is", null)
      .order("fecha", { ascending: false })
      .order("id", { ascending: true })
      .range(desde, desde + LOTE_RESERVAS - 1);

    if (error) return { reservas: filas, error: error.message };

    const lote = (data ?? []) as unknown as ReservaCliente[];
    filas.push(...lote.filter((fila) => fila.cliente_id && idsClientes.has(fila.cliente_id)));
    if (lote.length < LOTE_RESERVAS) break;
  }

  return { reservas: filas, error: null };
}

/** Agente del cliente: el de su reserva más reciente con `agente`, o su agencia. */
function resolverAgenteCliente(
  cliente: Client,
  reservas: ReservaCliente[],
  empresasPropias: string[],
  nombresEmpresas: Record<string, string>
): AgenteResuelto {
  for (const reserva of reservas) {
    const deNotas = agenteDeNotas(reserva.notas_especiales, reserva.notas_migracion);
    if (deNotas) return deNotas;
  }
  return resolverAgente({
    agenciaClienteId: cliente.agencia_propietaria_id,
    empresasPropias,
    nombresEmpresas,
  });
}

/** Fecha `YYYY-MM-DD` → `dd/mm/aaaa` (sin depender de la zona horaria). */
function fechaLegible(fecha: string | null): string {
  if (!fecha) return "—";
  const [anio, mes, dia] = fecha.slice(0, 10).split("-");
  if (!anio || !mes || !dia) return fecha;
  return `${dia}/${mes}/${anio}`;
}

/** Importe con la moneda de la reserva (`EUR` → `€`). */
function importeLegible(total: number | null, moneda: string | null): string {
  const codigo = (moneda ?? "EUR").toUpperCase();
  const importe = Number(total ?? 0).toLocaleString("es-ES");
  return `${importe} ${codigo === "EUR" ? "€" : codigo}`;
}

const etiquetaTipo = (tipo: string): string =>
  ETIQUETA_TIPO_INCIDENCIA[tipo as TipoIncidencia] ?? tipo;

const etiquetaResolucion = (resolucion: string): string =>
  ETIQUETA_RESOLUCION_INCIDENCIA[resolucion as ResolucionIncidencia] ?? resolucion;

const colorResolucion = (resolucion: string): string => {
  switch (resolucion) {
    case "pendiente":
      return "border-amber-500/30 bg-amber-500/10 text-amber-700";
    case "reprogramada":
      return "border-blue-500/30 bg-blue-500/10 text-blue-700";
    case "penalizacion":
      return "border-orange-500/30 bg-orange-500/10 text-orange-700";
    default:
      return "border-rose-500/30 bg-rose-500/10 text-rose-700";
  }
};

export default function ClientsPage() {
  const { t } = useIdioma();
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reservasPorCliente, setReservasPorCliente] = useState<Record<string, ReservaCliente[]>>({});
  /** 0049: nº de propuestas por cliente para las pastillas de la vista de flota. */
  const [propuestasPorCliente, setPropuestasPorCliente] = useState<Record<string, number>>({});
  const [incidenciasPorCliente, setIncidenciasPorCliente] = useState<
    Record<string, IncidenciaCliente[]>
  >({});
  const [barcos, setBarcos] = useState<Barco[]>([]);
  const [detalleCliente, setDetalleCliente] = useState<Client | null>(null);
  // 0049: visión global de flota (armador puro o admin). En modo flota la RLS
  // devuelve también los clientes de las agencias colaboradoras con actividad
  // en la flota, en solo lectura y con pastilla de origen.
  const [accesoFlota, setAccesoFlota] = useState<AccesoVisibilidadFlota | null>(null);
  const [nombresEmpresas, setNombresEmpresas] = useState<Record<string, string>>({});
  
  // Estados para el Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null); 
  
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  // Teléfono internacional: prefijo elegido + número nacional (Fase 4).
  const [phonePrefijo, setPhonePrefijo] = useState<PrefijoTelefono>(PREFIJO_TELEFONO_POR_DEFECTO);
  const [phone, setPhone] = useState("");
  // Proveniencia y referido (Bloque 3 de la Fase 7).
  const [proveniencia, setProveniencia] = useState("");
  const [provenienciaDetalle, setProvenienciaDetalle] = useState("");
  const [referidoPor, setReferidoPor] = useState("");
  const [saving, setSaving] = useState(false);

  const supabase = useMemo(() => createClient(), []);

  const fetchClients = useCallback(async () => {
    try {
      const [accesoFlotaActual, { data, error }, empresasRes] = await Promise.all([
        obtenerAccesoVisibilidadFlota(),
        supabase
          .from("clientes")
          // Solo las columnas que pinta la pantalla (antes `select("*")`).
          .select(
            "id, nombre, apellidos, email, phone, proveniencia, proveniencia_detalle, referido_por, agencia_propietaria_id"
          )
          .order("nombre", { ascending: true }),
        // 0061: el nombre de la empresa se reutiliza como agente cuando el
        // cliente viene de una agencia colaboradora.
        supabase.from("empresas").select("id, nombre"),
      ]);

      if (error) {
        setError(error.message);
        return;
      }

      // 0049: nombres de agencias colaboradoras para la pastilla de origen.
      setAccesoFlota(accesoFlotaActual);
      setNombresEmpresas(mapaNombresEmpresas(empresasRes.data));

      const cartera = (data || []) as Client[];
      setClients(cartera);

      const idsClientes = new Set(cartera.map((cliente) => cliente.id));

      if (idsClientes.size > 0) {
        // Historial de reservas y contratiempos por cliente (Bloque 2, v3 §8 y §10).
        // 0061: las reservas se paginan sin `.in(cliente_id, …)` (la URL de
        // PostgREST no admite 1.400+ ids) y también entran las históricas;
        // propuestas e incidencias se filtran en memoria por los clientes visibles.
        const [reservasDescarga, incidenciasRes, propuestasRes] = await Promise.all([
          descargarReservasDeClientes(supabase, idsClientes),
          supabase
            .from("incidencias")
            .select(
              "id, cliente_id, reservation_id, tipo, resolucion, description, created_at, es_fuerza_mayor"
            )
            .order("created_at", { ascending: false }),
          supabase.from("propuestas").select("cliente_id"),
        ]);

        if (reservasDescarga.error) setError(reservasDescarga.error);

        const reservas = reservasDescarga.reservas;

        const conteoPropuestas: Record<string, number> = {};
        ((propuestasRes.data ?? []) as { cliente_id: string | null }[]).forEach((fila) => {
          if (!fila.cliente_id || !idsClientes.has(fila.cliente_id)) return;
          conteoPropuestas[fila.cliente_id] = (conteoPropuestas[fila.cliente_id] ?? 0) + 1;
        });
        setPropuestasPorCliente(conteoPropuestas);

        const porCliente: Record<string, ReservaCliente[]> = {};
        reservas.forEach((reserva) => {
          if (!reserva.cliente_id) return;
          const actuales = porCliente[reserva.cliente_id] ?? [];
          actuales.push(reserva);
          porCliente[reserva.cliente_id] = actuales;
        });
        setReservasPorCliente(porCliente);

        const incidencias = (incidenciasRes.data ?? []) as IncidenciaCliente[];
        const incidenciasPorId: Record<string, IncidenciaCliente[]> = {};
        incidencias.forEach((incidencia) => {
          if (!incidencia.cliente_id || !idsClientes.has(incidencia.cliente_id)) return;
          const actuales = incidenciasPorId[incidencia.cliente_id] ?? [];
          actuales.push(incidencia);
          incidenciasPorId[incidencia.cliente_id] = actuales;
        });
        setIncidenciasPorCliente(incidenciasPorId);

        const barcoIds = Array.from(
          new Set(reservas.map((reserva) => reserva.barco_id).filter((id): id is string => Boolean(id)))
        );

        if (barcoIds.length > 0) {
          const { data: barcosData } = await supabase
            .from("barcos")
            .select("id, nombre")
            .in("id", barcoIds);
          setBarcos(barcosData ?? []);
        } else {
          setBarcos([]);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    let active = true;
    const load = async () => { if (active) await fetchClients(); };
    const timer = setTimeout(load, 0);
    return () => { active = false; clearTimeout(timer); };
  }, [fetchClients]);

  // 0061: agente visible por cliente (comercial de sus notas, agencia
  // colaboradora o cartera directa).
  const agentesPorCliente = useMemo(() => {
    const empresasPropias = accesoFlota?.empresasPropias ?? [];
    const mapa: Record<string, AgenteResuelto> = {};
    clients.forEach((cliente) => {
      mapa[cliente.id] = resolverAgenteCliente(
        cliente,
        reservasPorCliente[cliente.id] ?? [],
        empresasPropias,
        nombresEmpresas
      );
    });
    return mapa;
  }, [clients, reservasPorCliente, accesoFlota, nombresEmpresas]);

  const openCreateModal = () => {
    setEditingId(null);
    setFirstName(""); setLastName(""); setEmail(""); setPhone("");
    setPhonePrefijo(PREFIJO_TELEFONO_POR_DEFECTO);
    setProveniencia(""); setProvenienciaDetalle(""); setReferidoPor("");
    setIsModalOpen(true);
  };

  const openEditModal = (client: Client) => {
    const { prefijo, numero } = separarTelefono(client.phone);
    setEditingId(client.id);
    setFirstName(client.nombre);
    setLastName(client.apellidos);
    setEmail(client.email || "");
    setPhonePrefijo(prefijo);
    setPhone(numero);
    setProveniencia(client.proveniencia ?? "");
    setProvenienciaDetalle(client.proveniencia_detalle ?? "");
    setReferidoPor(client.referido_por ?? "");
    setIsModalOpen(true);
  };

  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    // El teléfono se guarda en formato internacional (`+<prefijo><dígitos>`).
    const telefonoCompleto = componerTelefono(phonePrefijo, phone);

    try {
      if (editingId) {
        const { error: updateError } = await supabase
          .from("clientes")
          .update({ nombre: firstName, apellidos: lastName, email, phone: telefonoCompleto || null })
          .eq("id", editingId);

        if (updateError) {
          toast.error("Error: " + updateError.message);
          return;
        }

        // Proveniencia y referido con validación Zod en servidor (Bloque 3).
        const crm = await actualizarClienteCRM({
          clienteId: editingId,
          proveniencia: proveniencia as Proveniencia,
          provenienciaDetalle,
          referidoPor,
        });

        if (!crm.ok) {
          toast.error(crm.error);
          return;
        }

        toast.success("Cliente actualizado");
      } else {
        // Alta con la agencia activa explícita (§6.4 #13).
        const resultado = await crearCliente({
          nombre: firstName,
          apellidos: lastName,
          email,
          telefono: telefonoCompleto,
          proveniencia: proveniencia as Proveniencia,
          provenienciaDetalle,
          referidoPor,
        });

        if (!resultado.ok) {
          toast.error(resultado.error);
          return;
        }
        toast.success("Cliente creado con éxito");
      }

      setIsModalOpen(false);
      await fetchClients();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 relative">
      <PageHeaderNautico
        eyebrow="CRM"
        titulo={accesoFlota?.modoFlota ? t("flota.clientes-titulo") : "Directorio de clientes"}
        subtitulo={
          accesoFlota?.modoFlota
            ? t("flota.clientes-subtitulo")
            : "Gestiona la base de datos de tus clientes y su consentimiento RGPD."
        }
        icono={Users}
        acciones={
          // 0049: el armador (modo flota, solo lectura) no da de alta clientes
          // en carteras ajenas; `crearCliente` exige agencia activa.
          accesoFlota?.soloLectura ? undefined : (
            <button onClick={openCreateModal} className="btn-lux w-full sm:w-auto">
              <UserPlus size={18} /> {t("boton.anadir-cliente")}
            </button>
          )
        }
      />

      {error && <div className="bg-red-500/10 border border-red-500 text-red-500 p-4 rounded-lg">Error: {error}</div>}

      {accesoFlota?.modoFlota && accesoFlota.soloLectura && (
        <div
          data-seccion-tour="aviso-flota-solo-lectura"
          className="rounded-xl border border-lux-turquoise/30 bg-lux-turquoise/5 px-4 py-3 text-xs text-slate-300"
        >
          {t("flota.aviso-solo-lectura")}
        </div>
      )}

      <div data-seccion-tour="tabla-clientes" className="surface lux-elevated min-w-0 overflow-x-clip rounded-2xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse align-middle">
            <thead>
              <tr className="bg-slate-50 text-slate-500 text-sm border-b border-slate-900/8">
                <th className="px-3 py-3 font-medium">{t("comun.nombre-completo")}</th>
                <th className="px-3 py-3 font-medium">{t("comun.email")}</th>
                <th className="px-3 py-3 font-medium">{t("comun.telefono")}</th>
                <th className="px-3 py-3 font-medium">{t("tabla.agente")}</th>
                <th className="px-3 py-3 font-medium text-right">{t("comunes.acciones")}</th>
              </tr>
            </thead>
            {/* APLICAMOS LA ANIMACIÓN AL TBODY */}
            <AnimatedTableBody className="divide-y divide-white/5">
              {loading ? (
                <tr><td colSpan={5} className="px-6 py-8 text-center text-slate-400">{t("comun.cargando-clientes")}</td></tr>
              ) : clients.length === 0 ? (
                <tr><td colSpan={5} className="px-6 py-8 text-center text-slate-400">{t("comun.sin-clientes")}</td></tr>
              ) : (
                <AnimatePresence>
                  {clients.map((c) => (
                    <AnimatedRow 
                      key={c.id} 
                      className="hover:bg-white/5 transition-colors group"
                    >
                      <td data-label={t("comun.cliente")} className="px-3 py-3 font-medium text-white flex items-center gap-2">
                        <Users size={16} className="shrink-0 text-blue-400" />
                        <span className="min-w-0">
                          <span className="block truncate">{c.nombre} {c.apellidos}</span>
                          {c.phone ? (
                            <span className="block text-[11px] font-normal text-slate-500">{c.phone}</span>
                          ) : null}
                          <span className="mt-1 flex flex-wrap items-center gap-1">
                            {provenienciaLegible(c.proveniencia, c.proveniencia_detalle) ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-lux-turquoise/40 bg-lux-turquoise/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-lux-sea">
                                {provenienciaLegible(c.proveniencia, c.proveniencia_detalle)}
                              </span>
                            ) : null}
                            {c.referido_por ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-lux-champagne/40 bg-lux-champagne/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-lux-champagne">
                                Ref. {c.referido_por}
                              </span>
                            ) : null}
                            {(reservasPorCliente[c.id]?.length ?? 0) >= 2 ? (
                              <span data-seccion-tour="insignia-recurrente" className="inline-flex items-center gap-1 rounded-full border border-lux-champagne/40 bg-lux-champagne/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-lux-champagne">
                                <Repeat size={9} /> {t("clientes.recurrente")} (
                                {reservasPorCliente[c.id].length} {t("clientes.reservas-plural")})
                              </span>
                            ) : null}
                            {accesoFlota?.modoFlota ? (
                              <>
                                <OrigenFlotaBadge
                                  agenciaId={c.agencia_propietaria_id}
                                  empresasPropias={accesoFlota.empresasPropias}
                                  nombresEmpresas={nombresEmpresas}
                                  tourId="origen-cliente"
                                />
                                <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                                  {reservasPorCliente[c.id]?.length ?? 0} {t("clientes.reservas-plural")}
                                </span>
                                <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                                  {propuestasPorCliente[c.id] ?? 0} {t("clientes.propuestas-plural")}
                                </span>
                              </>
                            ) : null}
                            {(incidenciasPorCliente[c.id]?.length ?? 0) > 0 ? (
                              <span data-seccion-tour="alerta-contratiempos" className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-rose-600">
                                <AlertTriangle size={9} />{" "}
                                {incidenciasPorCliente[c.id].length} {t("clientes.contratiempos-count")}
                              </span>
                            ) : null}
                          </span>
                        </span>
                      </td>
                      <td data-label={t("comun.email")} className="px-3 py-3 text-slate-300">
                        <span className="cell-truncate" title={c.email ?? undefined}>{c.email || "—"}</span>
                      </td>
                      <td data-label={t("comun.telefono")} className="px-3 py-3 text-slate-300">{c.phone || "—"}</td>
                      <td data-label={t("tabla.agente")} className="px-3 py-3">
                        {/* 0061: agente / responsable del cliente (notas del
                            histórico, agencia colaboradora o cartera directa). */}
                        <AgenteBadge
                          agente={agentesPorCliente[c.id] ?? AGENTE_DIRECTO}
                          tourId="agente-cliente"
                        />
                      </td>
                      <td data-label={t("comunes.acciones")} className="px-3 py-3 text-right opacity-80 group-hover:opacity-100 transition-opacity">
                        <button 
                          data-seccion-tour="historial-cliente"
                          onClick={() => setDetalleCliente(c)}
                          className="text-amber-600 hover:text-amber-700 bg-amber-500/10 hover:bg-amber-500/20 p-2 rounded-md transition-colors"
                          title={t("clientes.historial")}
                        >
                          <History size={16} />
                        </button>
                        {/* 0049: en modo flota (solo lectura) no se editan fichas ajenas. */}
                        {!accesoFlota?.soloLectura && (
                          <button 
                            onClick={() => openEditModal(c)}
                            className="text-blue-400 hover:text-blue-300 bg-blue-500/10 hover:bg-blue-500/20 p-2 rounded-md transition-colors"
                            title={t("clientes.editar")}
                          >
                            <Pencil size={16} />
                          </button>
                        )}
                      </td>
                    </AnimatedRow>
                  ))}
                </AnimatePresence>
              )}
            </AnimatedTableBody>
          </table>
        </div>
      </div>

      {/* MODAL CRISTAL */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="bg-[#0f172a]/95 backdrop-blur-2xl rounded-2xl border border-white/10 shadow-2xl w-full max-w-md overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex justify-between items-center p-6 border-b border-white/10 shrink-0">
              <h2 className="text-xl font-bold text-white">
                {editingId ? t("clientes.editar") : t("clientes.anadir-nuevo")}
              </h2>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-white transition-colors"><X size={20} /></button>
            </div>
            <form onSubmit={handleSaveClient} className="p-6 space-y-4 overflow-y-auto custom-scrollbar">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">{t("clientes.nombre")}</label>
                  <input type="text" required value={firstName} onChange={(e) => setFirstName(e.target.value)} className="w-full bg-white/5 text-white px-4 py-2.5 rounded-lg border border-white/10 focus:outline-none focus:border-blue-500 transition-colors" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">{t("clientes.apellido")}</label>
                  <input type="text" required value={lastName} onChange={(e) => setLastName(e.target.value)} className="w-full bg-white/5 text-white px-4 py-2.5 rounded-lg border border-white/10 focus:outline-none focus:border-blue-500 transition-colors" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">{t("comun.email")}</label>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full bg-white/5 text-white px-4 py-2.5 rounded-lg border border-white/10 focus:outline-none focus:border-blue-500 transition-colors" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">{t("comun.telefono")}</label>
                <div className="flex gap-2">
                  <select
                    aria-label="Prefijo internacional"
                    value={phonePrefijo}
                    onChange={(e) => setPhonePrefijo(e.target.value as PrefijoTelefono)}
                    className="w-[7.5rem] shrink-0 bg-white/5 text-white px-3 py-2.5 rounded-lg border border-white/10 focus:outline-none focus:border-blue-500 transition-colors"
                  >
                    {PREFIJOS_TELEFONO.map((opcion) => (
                      <option key={opcion.valor} value={opcion.valor} className="bg-slate-800">
                        {opcion.etiqueta}
                      </option>
                    ))}
                  </select>
                  <input
                    type="tel"
                    inputMode="tel"
                    placeholder={phonePrefijo === 'otro' ? '+44 7700 900123' : '600 000 000'}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full bg-white/5 text-white px-4 py-2.5 rounded-lg border border-white/10 focus:outline-none focus:border-blue-500 transition-colors"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">{t("leads.como-conocio")}</label>
                  <select
                    value={proveniencia}
                    onChange={(e) => setProveniencia(e.target.value)}
                    className="w-full bg-white/5 text-white px-4 py-2.5 rounded-lg border border-white/10 focus:outline-none focus:border-blue-500 transition-colors"
                  >
                    <option value="" className="bg-slate-800">{t("comun.sin-dato")}</option>
                    {PROVENIENCIAS.map((opcion) => (
                      <option key={opcion.valor} value={opcion.valor} className="bg-slate-800">
                        {opcion.etiqueta}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">{t("leads.referido-por")}</label>
                  <input
                    type="text"
                    value={referidoPor}
                    onChange={(e) => setReferidoPor(e.target.value)}
                    maxLength={120}
                    placeholder="Amigo, concierge, agencia…"
                    className="w-full bg-white/5 text-white px-4 py-2.5 rounded-lg border border-white/10 focus:outline-none focus:border-blue-500 transition-colors"
                  />
                </div>
              </div>

              {requiereDetalleProveniencia(proveniencia) && (
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">{t("leads.detalle-otro")}</label>
                  <input
                    type="text"
                    value={provenienciaDetalle}
                    onChange={(e) => setProvenienciaDetalle(e.target.value)}
                    maxLength={180}
                    placeholder="Feria, revista, evento privado…"
                    className="w-full bg-white/5 text-white px-4 py-2.5 rounded-lg border border-white/10 focus:outline-none focus:border-blue-500 transition-colors"
                  />
                </div>
              )}

              <div className="pt-4 flex flex-col sm:flex-row gap-3 shrink-0">
                <button type="button" onClick={() => setIsModalOpen(false)} className="flex-1 bg-white/5 hover:bg-white/10 text-white font-medium py-2.5 rounded-lg transition-colors order-2 sm:order-1">{t("boton.cancelar")}</button>
                <button type="submit" disabled={saving} className="flex-1 bg-blue-600 hover:bg-blue-500 text-white font-bold py-2.5 rounded-lg transition-all disabled:opacity-50 order-1 sm:order-2">
                  {saving ? t("boton.guardar") + "..." : (editingId ? t("clientes.actualizar") : t("clientes.guardar-cliente"))}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* HISTORIAL DEL CLIENTE: RESERVAS + CONTRATIEMPOS (Bloque 2) */}
      {detalleCliente && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0f172a]/95 shadow-2xl backdrop-blur-2xl">
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/10 p-5">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  {t("clientes.historial-cliente")}
                </p>
                <h2 className="mt-1 truncate font-display text-xl font-bold text-white">
                  {detalleCliente.nombre} {detalleCliente.apellidos}
                </h2>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {(reservasPorCliente[detalleCliente.id]?.length ?? 0) >= 2 ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-lux-champagne/40 bg-lux-champagne/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-lux-champagne">
                      <Repeat size={9} /> {t("clientes.recurrente")} (
                      {reservasPorCliente[detalleCliente.id].length} {t("clientes.reservas-plural")})
                    </span>
                  ) : (
                    <span className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-300">
                      {reservasPorCliente[detalleCliente.id]?.length ?? 0} {t("clientes.reserva-count")}
                    </span>
                  )}
                  {(incidenciasPorCliente[detalleCliente.id]?.length ?? 0) > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-rose-300">
                      <AlertTriangle size={9} />{" "}
                      {incidenciasPorCliente[detalleCliente.id].length} {t("clientes.contratiempos-count")}
                    </span>
                  ) : null}
                  {/* 0061: agente / responsable del cliente. */}
                  <AgenteBadge
                    agente={agentesPorCliente[detalleCliente.id] ?? AGENTE_DIRECTO}
                    tourId="agente-historial-cliente"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetalleCliente(null)}
                className="text-slate-400 transition-colors hover:text-white"
                aria-label="Cerrar"
              >
                <X size={20} />
              </button>
            </div>

            <div className="custom-scrollbar flex-1 space-y-5 overflow-y-auto p-5">
              <section>
                <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-white">
                  <CalendarDays size={15} className="text-blue-400" /> {t("nav.reservas")}
                </h3>
                {(reservasPorCliente[detalleCliente.id]?.length ?? 0) === 0 ? (
                  <p className="rounded-xl border border-white/10 bg-white/5 px-3 py-3 text-xs text-slate-400">
                    {t("clientes.sin-reservas-cliente")}
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {reservasPorCliente[detalleCliente.id].map((reserva) => {
                      // 0061: cada reserva del historial (también las históricas)
                      // muestra barco, temporada, importe/divisa y agente.
                      const agenteReserva = resolverAgente({
                        agenciaPropuestaId: reserva.propuestas?.agencia_id,
                        agenciaClienteId: detalleCliente.agencia_propietaria_id,
                        notas: [reserva.notas_especiales, reserva.notas_migracion],
                        empresasPropias: accesoFlota?.empresasPropias ?? [],
                        nombresEmpresas,
                      });
                      return (
                        <li
                          key={reserva.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5"
                        >
                          <span className="min-w-0">
                            <span className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-white">
                              <Ship size={13} className="shrink-0 text-slate-400" />
                              {barcos.find((barco) => barco.id === reserva.barco_id)?.nombre ??
                                "Barco"}
                              {reserva.es_historica ? (
                                <span
                                  title={t("reservas.historica-ayuda")}
                                  data-seccion-tour="insignia-historica"
                                  className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-600"
                                >
                                  <History size={9} /> {t("reservas.historica")}
                                </span>
                              ) : null}
                            </span>
                            <span className="mt-0.5 block text-[11px] text-slate-400">
                              {fechaLegible(reserva.fecha)} · {reserva.clave_franja} ·{" "}
                              {importeLegible(reserva.total_price, reserva.moneda)}
                            </span>
                            <span className="mt-1 flex flex-wrap items-center gap-1">
                              <AgenteBadge agente={agenteReserva} tourId="agente-historial" />
                            </span>
                          </span>
                          <span className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-300">
                            {(reserva.status ?? "pendiente").replace("_", " ")}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              <section>
                <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-white">
                  <AlertTriangle size={15} className="text-rose-400" /> {t("clientes.contratiempos-registrados")}
                </h3>
                {(incidenciasPorCliente[detalleCliente.id]?.length ?? 0) === 0 ? (
                  <p className="rounded-xl border border-white/10 bg-white/5 px-3 py-3 text-xs text-slate-400">
                    {t("clientes.sin-contratiempos")}
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {incidenciasPorCliente[detalleCliente.id].map((incidencia) => {
                      const reserva = incidencia.reservation_id
                        ? reservasPorCliente[detalleCliente.id]?.find(
                            (fila) => fila.id === incidencia.reservation_id
                          )
                        : null;

                      return (
                        <li
                          key={incidencia.id}
                          className="rounded-xl border border-white/10 bg-white/5 px-3 py-2.5"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <p className="flex items-center gap-1.5 text-sm font-semibold text-white">
                              <AlertTriangle size={13} className="text-rose-400" />
                              {etiquetaTipo(incidencia.tipo)}
                              {incidencia.es_fuerza_mayor ? (
                                <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-amber-300">
                                  {t("clientes.fuerza-mayor")}
                                </span>
                              ) : null}
                            </p>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${colorResolucion(
                                incidencia.resolucion
                              )}`}
                            >
                              {etiquetaResolucion(incidencia.resolucion)}
                            </span>
                          </div>
                          {incidencia.description ? (
                            <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                              {incidencia.description}
                            </p>
                          ) : null}
                          <p className="mt-1 text-[10px] text-slate-500">
                            {reserva
                              ? `${t("clientes.reserva-del")} ${fechaLegible(reserva.fecha)} · ${reserva.clave_franja}`
                              : t("clientes.reserva-no-disponible")}
                            {incidencia.created_at
                              ? ` · ${t("clientes.registrado-el")} ${fechaLegible(incidencia.created_at)}`
                              : ""}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>

            <div className="shrink-0 border-t border-white/10 bg-white/5 p-4">
              <button
                type="button"
                onClick={() => setDetalleCliente(null)}
                className="w-full rounded-xl bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/15"
              >
                {t("comun.cerrar")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
