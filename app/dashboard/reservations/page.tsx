"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { createClient } from "@/utils/client";
import type { Database } from "@/utils/database.types";
import Image from "next/image";
import { toast } from "sonner"; 
import { motion, AnimatePresence } from "framer-motion";
import { 
  Eye, CreditCard, Banknote, Users, ClipboardList, ClipboardCheck, Gift, 
  FileText, AlertTriangle, Coins, Plus, Check, Trash2, 
  X, QrCode, Printer, PenTool, CheckCircle2, Anchor,
  CalendarCheck, CalendarPlus, FileUp, History,
  LucideIcon // <-- IMPORTAMOS EL TIPO OFICIAL
} from "lucide-react";
import {
  cancelarReservaYReembolsar,
  previsualizarCancelacion,
  type MotivoCancelacion,
  type PlanCancelacion,
} from "@/app/actions/cancelaciones";
import PageHeaderNautico from "../components/PageHeaderNautico";
import ItinerarioCalendar, {
  ToggleVistaItinerario,
  type EventoItinerario,
  type VistaItinerario,
} from "../components/ItinerarioCalendar";
import { horasDeClaveFranja } from "@/utils/operacion";
import CobroDepositoBroker from "./CobroDepositoBroker";
import ImportadorReservasHistoricas from "./ImportadorReservasHistoricas";
import AltaReservaManual from "./AltaReservaManual";
import HistorialMovimientos from "../components/HistorialMovimientos";
import ChecklistReserva from "../components/ChecklistReserva";
import { useIdioma } from "../components/IdiomaProvider";
import OrigenFlotaBadge from "../components/OrigenFlotaBadge";
import AgenteBadge from "../components/AgenteBadge";
import ModalConfirmarCobro from "../components/ModalConfirmarCobro";
import { formatearMoneda } from "@/app/client/[id]/formato";
import { obtenerAccesoVisibilidadFlota } from "@/app/actions/sesion";
import { mapaNombresEmpresas } from "@/utils/origen-flota";
import { resolverAgente } from "@/utils/agente";
import type { AccesoVisibilidadFlota } from "@/utils/sesion";
import {
  anioActual,
  construirAniosDisponibles,
  obtenerAniosDisponibles,
  rangoDeAnio,
  type AniosDisponibles,
} from "@/utils/anios-operativos";
import { normalizarBusqueda, parsearCamposNota } from "@/utils/notas-historicas";

type Row<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];

type Reservation = Row<"reservas"> & {
  clientes: {
    nombre: string;
    apellidos: string;
    email: string | null;
    /** 0061: agencia dueña de la ficha, usada como agente si es colaboradora. */
    agencia_propietaria_id: string | null;
  } | null;
  barcos: { nombre: string } | null;
  /** 0049: propuesta de origen, para etiquetar la agencia que la trajo. */
  propuestas: { agencia_id: string | null } | null;
};
// La tabla solo necesita estos campos: el depósito/saldo pendiente se calcula
// con los pagos completados de la reserva (antes se traía la fila entera).
type Payment = Pick<Row<"pagos">, "reserva_id" | "status" | "amount">;
type Passenger = Row<"pasajeros">;
type Task = Row<"tareas">;
type Extra = Row<"extras">;
type SelectedExtra = Row<"lineas_reserva">;
type Contract = Row<"contratos">;
/** Contrato electrónico a nombre del capitán (Bloque D, `0038`): gate del QR. */
type ContratoCapitan = Row<"reserva_contratos">;
type Incident = Row<"incidencias">;
type Tip = Row<"propinas">;

type TabId = "pasajeros" | "tareas" | "extras" | "checklist" | "contrato" | "incidencias" | "propinas" | "cancelacion";

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.05 } }
};

const item = {
  hidden: { opacity: 0, x: -20 },
  show: { opacity: 1, x: 0 }
};

/** Fila del archivo histórico con las notas del PDF ya troceadas. */
type FilaArchivo = {
  reserva: Reservation;
  campos: { clave: string; etiqueta: string; valor: string }[];
  ocasion: string | null;
  extras: string | null;
  deposito: string | null;
  saldo: string | null;
  texto: string;
};

/**
 * 0059 · Descarga TODAS las reservas históricas del año pedido («todos» = el
 * archivo completo). PostgREST corta en 1.000 filas por respuesta y el archivo
 * 2023-2026 tiene 1.610, así que se pide por bloques hasta agotarlo.
 */
async function descargarHistoricas(
  supabase: ReturnType<typeof createClient>,
  anio: string
): Promise<Reservation[]> {
  const TAMANO_LOTE = 500;
  const filas: Reservation[] = [];

  for (let offset = 0; ; offset += TAMANO_LOTE) {
    const rango = anio === "todos" ? { desde: "1900-01-01", hasta: "2999-12-31" } : rangoDeAnio(Number(anio));
    const { data, error } = await supabase
      .from("reservas")
      .select(
        `*, clientes (nombre, apellidos, email, agencia_propietaria_id), barcos (nombre), propuestas (agencia_id)`
      )
      .eq("es_historica", true)
      .gte("fecha", rango.desde)
      .lte("fecha", rango.hasta)
      .order("fecha", { ascending: false })
      .order("id", { ascending: true })
      .range(offset, offset + TAMANO_LOTE - 1);
    if (error) throw error;

    const lote = (data ?? []) as Reservation[];
    filas.push(...lote);
    if (lote.length < TAMANO_LOTE) break;
  }

  return filas;
}

export default function ReservationsPage() {
  const { t } = useIdioma();
  const etiquetaEstadoReserva = (estado: string | null): string => {
    switch (estado) {
      case "pagada": return t("estado.pagada");
      case "confirmada": return t("estado.confirmada");
      case "pendiente_pago": return t("estado.pendiente-pago");
      case "en_curso": return t("estado.en_curso");
      case "completada": return t("estado.completada");
      case "cancelada": return t("estado.cancelada");
      case "pendiente": return t("estado.pendiente");
      default: return estado ?? "";
    }
  };
  const [reservations, setReservations] = useState<Reservation[]>([]);
  // 0049: visión global de flota (armador puro o admin) — pastilla de origen.
  const [accesoFlota, setAccesoFlota] = useState<AccesoVisibilidadFlota | null>(null);
  const [nombresEmpresas, setNombresEmpresas] = useState<Record<string, string>>({});
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);

  // 0068: cobro de depósito (30 % exacto) o de saldo pendiente con diálogo
  // propio accesible, en lugar de `window.confirm`.
  const [cobroPendiente, setCobroPendiente] = useState<{
    tipo: "deposito" | "saldo";
    reserva: Reservation;
    importe: number;
  } | null>(null);
  const enviandoCobro =
    cobroPendiente !== null && processingId === cobroPendiente.reserva.id;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedRes, setSelectedRes] = useState<Reservation | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>("pasajeros");
  
  const [passengers, setPassengers] = useState<Passenger[]>([]);
  const [pFirstName, setPFirstName] = useState("");
  const [pLastName, setPLastName] = useState("");
  const [pDocument, setPDocument] = useState("");
  const [savingPassenger, setSavingPassenger] = useState(false);

  const [tasks, setTasks] = useState<Task[]>([]);
  const [taskDesc, setTaskDesc] = useState("");
  const [savingTask, setSavingTask] = useState(false);

  const [catalogExtras, setCatalogExtras] = useState<Extra[]>([]);
  const [selectedExtras, setSelectedExtras] = useState<SelectedExtra[]>([]);
  const [savingExtra, setSavingExtra] = useState(false);

  const [contract, setContract] = useState<Contract | null>(null);
  const [contratoCapitan, setContratoCapitan] = useState<ContratoCapitan | null>(null);
  const [signingContract, setSigningContract] = useState(false);
  const [signatureName, setSignatureName] = useState("");

  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [incidentDesc, setIncidentDesc] = useState("");
  const [savingIncident, setSavingIncident] = useState(false);

  const [tips, setTips] = useState<Tip[]>([]);
  const [tipAmount, setTipAmount] = useState("");
  const [tipNotes, setTipNotes] = useState("");
  const [savingTip, setSavingTip] = useState(false);

  const [motivoCancelacion, setMotivoCancelacion] = useState<MotivoCancelacion>("agencia");
  const [detalleCancelacion, setDetalleCancelacion] = useState("");
  const [planCancelacion, setPlanCancelacion] = useState<PlanCancelacion | null>(null);
  const [calculandoCancelacion, setCalculandoCancelacion] = useState(false);
  const [cancelando, setCancelando] = useState(false);

  // Vista del itinerario: lista (tabla) o calendario mes/semana (Fase 4).
  const [vista, setVista] = useState<VistaItinerario>("lista");

  // 0051: importador de reservas históricas (PDF 2023-2026) y alta manual 2027.
  const [importadorAbierto, setImportadorAbierto] = useState(false);
  const [altaManualAbierta, setAltaManualAbierta] = useState(false);

  // 0059: vista y años — operativas del año elegido (por defecto el actual) vs
  // archivo histórico importado, con filtro rápido por año y búsqueda libre.
  const [vistaReservas, setVistaReservas] = useState<"operativas" | "historicas">("operativas");
  const [anios, setAnios] = useState<AniosDisponibles>(() => construirAniosDisponibles([]));
  const [anioOperativo, setAnioOperativo] = useState(() => String(anioActual()));
  const [anioArchivo, setAnioArchivo] = useState("todos");
  const [busquedaArchivo, setBusquedaArchivo] = useState("");
  const [historicas, setHistoricas] = useState<Reservation[]>([]);
  const [cargandoHistoricas, setCargandoHistoricas] = useState(false);

  const supabase = useMemo(() => createClient(), []);

  // Eventos del itinerario con lo que puede ver la agencia o el armador.
  const eventosItinerario: EventoItinerario[] = useMemo(
    () =>
      reservations.map((reserva) => {
        const horas = horasDeClaveFranja(reserva.clave_franja);
        const cliente = [reserva.clientes?.nombre, reserva.clientes?.apellidos]
          .filter(Boolean)
          .join(" ")
          .trim();

        return {
          id: reserva.id,
          fecha: reserva.fecha,
          horaInicio: horas.inicio,
          horaFin: horas.fin,
          franja: reserva.clave_franja,
          barco: reserva.barcos?.nombre ?? "Barco",
          cliente: cliente.length > 0 ? cliente : null,
          pasajeros: null,
          estado: reserva.status ?? "pendiente_pago",
          empresa: null,
          detalle: null,
          importe: Number(reserva.total_price) || null,
        } satisfies EventoItinerario;
      }),
    [reservations]
  );

  // Brief v1.0 (0044): opciones para el formulario «Cobré el depósito» del broker.
  const reservasParaDeposito = useMemo(
    () =>
      reservations.map((reserva) => {
        const cliente =
          `${reserva.clientes?.nombre ?? ""} ${reserva.clientes?.apellidos ?? ""}`.trim() ||
          "Cliente";
        return {
          id: reserva.id,
          etiqueta: `${reserva.fecha} · ${reserva.clave_franja ?? "franja"} · ${
            reserva.barcos?.nombre ?? "Barco"
          } · ${cliente}`,
        };
      }),
    [reservations]
  );

  // 0059: archivo histórico con las notas del PDF ya troceadas + búsqueda por
  // cualquier campo extraído (cliente, barco, agente, ocasión, extras, IVA,
  // bebidas, depósito/saldo…).
  const historicasVisibles = useMemo(() => {
    const consulta = normalizarBusqueda(busquedaArchivo);
    const filas: FilaArchivo[] = historicas.map((reserva) => {
      const campos = parsearCamposNota(reserva.notas_especiales, reserva.notas_migracion);
      const valorDe = (clave: string) => campos.find((campo) => campo.clave === clave)?.valor ?? null;
      const cliente = [reserva.clientes?.nombre, reserva.clientes?.apellidos].filter(Boolean).join(" ").trim();
      const texto = normalizarBusqueda(
        [
          cliente,
          reserva.clientes?.email ?? "",
          reserva.barcos?.nombre ?? "",
          reserva.fecha,
          reserva.clave_franja,
          reserva.status ?? "",
          reserva.capitan_nombre ?? "",
          ...campos.map((campo) => `${campo.etiqueta} ${campo.valor}`),
        ].join(" · ")
      );
      return {
        reserva,
        campos,
        ocasion: valorDe("ocasion"),
        extras: valorDe("extras"),
        deposito: valorDe("deposito"),
        saldo: valorDe("saldo"),
        texto,
      };
    });
    return consulta === "" ? filas : filas.filter((fila) => fila.texto.includes(consulta));
  }, [historicas, busquedaArchivo]);

  const fetchData = useCallback(async () => {
    try {
      const rango = rangoDeAnio(Number(anioOperativo));
      const [resRes, payRes, accesoFlotaActual, empRes, aniosBd] = await Promise.all([
        // 0059: la lista operativa solo trae reservas vivas del año elegido.
        supabase
          .from("reservas")
          .select(
            `*, clientes (nombre, apellidos, email, agencia_propietaria_id), barcos (nombre), propuestas (agencia_id)`
          )
          .eq("es_historica", false)
          .gte("fecha", rango.desde)
          .lte("fecha", rango.hasta)
          .order("fecha", { ascending: true }),
        supabase.from("pagos").select("reserva_id, status, amount"),
        obtenerAccesoVisibilidadFlota(),
        // 0049: nombres de agencias colaboradoras para la pastilla de origen.
        // Viaja en la misma ronda: la RLS de `empresas` ya filtra lo que toca.
        supabase.from("empresas").select("id, nombre"),
        // 0059: años disponibles (BD + año actual + siguiente), sin hardcodear.
        obtenerAniosDisponibles(supabase),
      ]);
      if (resRes.error) throw resRes.error;
      if (payRes.error) throw payRes.error;
      setReservations(resRes.data || []);
      setPayments(payRes.data || []);
      setAccesoFlota(accesoFlotaActual);
      // 0061: el nombre de la empresa también se usa como agente de la reserva.
      setNombresEmpresas(mapaNombresEmpresas(empRes.data));
      setAnios(aniosBd);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar datos");
    } finally {
      setLoading(false);
    }
  }, [supabase, anioOperativo]);

  useEffect(() => {
    let active = true;
    const loadInitialData = async () => {
      if (active) await fetchData();
    };
    const timer = setTimeout(loadInitialData, 0);
    return () => { active = false; clearTimeout(timer); };
  }, [fetchData]);

  // 0059: el archivo histórico se carga solo al abrir esa vista o cambiar de año.
  const fetchHistoricas = useCallback(async () => {
    setCargandoHistoricas(true);
    try {
      setHistoricas(await descargarHistoricas(supabase, anioArchivo));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar el archivo histórico");
    } finally {
      setCargandoHistoricas(false);
    }
  }, [supabase, anioArchivo]);

  useEffect(() => {
    if (vistaReservas !== "historicas") return;
    // Diferido como la carga inicial: el efecto no debe hacer setState directo.
    const timer = setTimeout(() => { void fetchHistoricas(); }, 0);
    return () => clearTimeout(timer);
  }, [vistaReservas, fetchHistoricas]);

  /**
   * 0068: depósito = exactamente el 30 % del importe de la reserva. Sin el
   * recargo fijo de 20 € que se sumaba antes; se redondea a céntimos.
   */
  const importeDeposito = (res: Reservation): number => {
    const total = Number(res.total_price) || 0;
    return Math.round(total * 0.3 * 100) / 100;
  };

  /** Abre el diálogo de cobro del depósito (no cobra todavía). */
  const handleChargeDeposit = (res: Reservation) => {
    const importe = importeDeposito(res);
    if (importe <= 0) return;
    setCobroPendiente({ tipo: "deposito", reserva: res, importe });
  };

  /** Abre el diálogo de cobro del saldo pendiente (no cobra todavía). */
  const handleChargePending = (res: Reservation, exactAmount: number) => {
    if (exactAmount <= 0) return;
    setCobroPendiente({ tipo: "saldo", reserva: res, importe: exactAmount });
  };

  const cerrarCobro = () => {
    if (enviandoCobro) return;
    setCobroPendiente(null);
  };

  /** Registra el pago confirmado en el diálogo (depósito → confirmada, saldo → pagada). */
  const confirmarCobro = async () => {
    if (!cobroPendiente) return;
    const { reserva, importe, tipo } = cobroPendiente;
    const esDeposito = tipo === "deposito";

    setProcessingId(reserva.id);
    try {
      const { error: payError } = await supabase.from("pagos").insert([{
        reserva_id: reserva.id,
        type: esDeposito ? "deposito" : "saldo",
        method: esDeposito ? "stripe" : "efectivo",
        amount: importe,
        status: "completado",
      }]);
      if (payError) throw new Error(payError.message);

      await supabase
        .from("reservas")
        .update({ status: esDeposito ? "confirmada" : "pagada" })
        .eq("id", reserva.id);
      await fetchData();
      const importeTexto = formatearMoneda(importe, reserva.moneda);
      toast.success(
        esDeposito
          ? `Depósito de ${importeTexto} cobrado`
          : `Saldo de ${importeTexto} cobrado`
      );
      setCobroPendiente(null);
    } catch (err) {
      toast.error("Error: " + (err instanceof Error ? err.message : "Desconocido"));
    } finally {
      setProcessingId(null);
    }
  };

  const openDetailsModal = async (res: Reservation) => {
    setSelectedRes(res);
    setIsModalOpen(true);
    setActiveTab("pasajeros");
    setPFirstName(""); setPLastName(""); setPDocument(""); setTaskDesc(""); setSignatureName(""); setIncidentDesc(""); setTipAmount(""); setTipNotes("");

    // 0059: las históricas abren la ficha del PDF tal cual: no tienen
    // pasajeros, tareas, contrato, checklist ni extras vivos que consultar.
    if (res.es_historica) {
      setPassengers([]);
      setTasks([]);
      setSelectedExtras([]);
      setContract(null);
      setContratoCapitan(null);
      setIncidents([]);
      setTips([]);
      return;
    }

    const [passRes, taskRes, extrasRes, catRes, contractRes, contratoCapitanRes, incRes, tipRes] = await Promise.all([
      supabase.from("pasajeros").select("*").eq("reserva_id", res.id),
      supabase.from("tareas").select("*").eq("reservation_id", res.id),
      supabase.from("lineas_reserva").select("*").eq("reserva_id", res.id).eq("tipo", "extra"),
      supabase.from("extras").select("*").eq("is_active", true),
      supabase.from("contratos").select("*").eq("reservation_id", res.id).maybeSingle(),
      // Bloque D (`0038`): contrato a nombre del capitán; gatea el QR real.
      supabase.from("reserva_contratos").select("*").eq("reserva_id", res.id).maybeSingle(),
      supabase.from("incidencias").select("*").eq("reservation_id", res.id).order("created_at", { ascending: false }),
      supabase.from("propinas").select("*").eq("reserva_id", res.id).order("created_at", { ascending: false })
    ]);
    
    setPassengers(passRes.data || []);
    setTasks(taskRes.data || []);
    setSelectedExtras(extrasRes.data || []);
    setCatalogExtras(catRes.data || []);
    setContract(contractRes.data || null);
    setContratoCapitan(contratoCapitanRes.data || null);
    setIncidents(incRes.data || []);
    setTips(tipRes.data || []);
  };

  const handleAddExtraToRes = async (extra: Extra) => {
    if (!selectedRes) return;
    setSavingExtra(true);
    const { data, error } = await supabase.from("lineas_reserva").insert([{
      reserva_id: selectedRes.id, tipo: "extra", referencia_id: extra.id, importe: extra.price
    }]).select().single();

    if (error) {
      toast.error("Error al añadir el extra: " + error.message);
    } else if (data) {
      setSelectedExtras([...selectedExtras, data]);
      const newTotal = (Number(selectedRes.total_price) || 0) + (Number(extra.price) || 0);
      const { error: updateError } = await supabase.from("reservas").update({ total_price: newTotal }).eq("id", selectedRes.id);
      
      if (updateError) {
        toast.error("Error al actualizar total: " + updateError.message);
      } else {
        setSelectedRes({ ...selectedRes, total_price: newTotal });
        await fetchData();
        toast.success("Extra añadido");
      }
    }
    setSavingExtra(false);
  };

  const handleRemoveExtraFromRes = async (id: string, importe: number) => {
    if (!selectedRes) return;
    const { error } = await supabase.from("lineas_reserva").delete().eq("id", id);
    if (!error) {
      setSelectedExtras(selectedExtras.filter(e => e.id !== id));
      const newTotal = (Number(selectedRes.total_price) || 0) - (Number(importe) || 0);
      await supabase.from("reservas").update({ total_price: newTotal }).eq("id", selectedRes.id);
      setSelectedRes({ ...selectedRes, total_price: newTotal });
      await fetchData();
      toast.success("Extra eliminado");
    }
  };

  const handleAddPassenger = async (e: React.FormEvent) => {
    e.preventDefault(); if (!selectedRes) return; setSavingPassenger(true);
    const { data, error } = await supabase.from("pasajeros").insert([{ reserva_id: selectedRes.id, first_name: pFirstName, last_name: pLastName, document_id: pDocument }]).select().single();
    if (!error && data) { setPassengers([...passengers, data]); setPFirstName(""); setPLastName(""); setPDocument(""); toast.success("Pasajero añadido"); }
    setSavingPassenger(false);
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault(); if (!selectedRes) return; setSavingTask(true);
    const { data, error } = await supabase.from("tareas").insert([{ reservation_id: selectedRes.id, description: taskDesc, status: 'pendiente' }]).select().single();
    if (!error && data) { setTasks([...tasks, data]); setTaskDesc(""); toast.success("Tarea añadida"); }
    setSavingTask(false);
  };

  const handleToggleTask = async (id: string, currentStatus: string | null) => {
    const newStatus = currentStatus === 'pendiente' ? 'completada' : 'pendiente';
    await supabase.from("tareas").update({ status: newStatus }).eq("id", id);
    setTasks(tasks.map(t => t.id === id ? { ...t, status: newStatus } : t));
  };

  const handleSignContract = async () => {
    if (!selectedRes) return;
    if (!signatureName.trim()) { toast.warning("Escribe tu nombre para firmar."); return; }
    setSigningContract(true);
    try {
      if (contract) {
        await supabase.from("contratos").update({ status: 'firmado', signed_at: new Date().toISOString(), signed_by: signatureName }).eq("id", contract.id);
      } else {
        const { data } = await supabase.from("contratos").insert([{ reservation_id: selectedRes.id, status: 'firmado', signed_at: new Date().toISOString(), signed_by: signatureName, version: 'v1.0' }]).select().single();
        if (data) setContract(data);
      }
      toast.success("¡Contrato firmado con éxito!");
      await openDetailsModal(selectedRes);
    } catch (err) { 
      toast.error("Error al firmar contrato: " + (err instanceof Error ? err.message : "Desconocido"));
    } finally { setSigningContract(false); }
  };

  const handleAddIncident = async (e: React.FormEvent) => {
    e.preventDefault(); if (!selectedRes) return; setSavingIncident(true);
    const { data, error } = await supabase.from("incidencias").insert([{ reservation_id: selectedRes.id, description: incidentDesc, status: 'abierta' }]).select().single();
    if (!error && data) { setIncidents([data, ...incidents]); setIncidentDesc(""); toast.warning("Incidencia reportada"); }
    setSavingIncident(false);
  };

  const handleResolveIncident = async (id: string) => {
    await supabase.from("incidencias").update({ status: 'resuelta' }).eq("id", id);
    setIncidents(incidents.map(i => i.id === id ? { ...i, status: 'resuelta' } : i));
    toast.success("Incidencia resuelta");
  };

  const handleAddTip = async (e: React.FormEvent) => {
    e.preventDefault(); if (!selectedRes) return; setSavingTip(true);
    const { data, error } = await supabase.from("propinas").insert([{ reserva_id: selectedRes.id, importe: Number(tipAmount), notas: tipNotes }]).select().single();
    if (!error && data) { setTips([data, ...tips]); setTipAmount(""); setTipNotes(""); toast.success("Propina registrada"); }
    setSavingTip(false);
  };

  // --- Cancelación con reembolso (v3 §8) ---
  const handlePrevisualizarCancelacion = async () => {
    if (!selectedRes) return;
    setCalculandoCancelacion(true);
    const resultado = await previsualizarCancelacion({
      reservaId: selectedRes.id,
      motivo: motivoCancelacion,
    });
    setCalculandoCancelacion(false);

    if (!resultado.ok) {
      setPlanCancelacion(null);
      toast.error(resultado.error);
      return;
    }

    setPlanCancelacion(resultado.data);
  };

  const handleCancelarReserva = async () => {
    if (!selectedRes || !planCancelacion) return;

    const confirmado = window.confirm(
      `¿Cancelar la reserva y reembolsar ${planCancelacion.importeReembolso.toFixed(2)} € (${planCancelacion.porcentaje} %)?`
    );
    if (!confirmado) return;

    setCancelando(true);
    const resultado = await cancelarReservaYReembolsar({
      reservaId: selectedRes.id,
      motivo: motivoCancelacion,
      detalle: detalleCancelacion.trim() !== "" ? detalleCancelacion : undefined,
    });
    setCancelando(false);

    if (!resultado.ok) {
      toast.error(resultado.error);
      return;
    }

    toast.success(
      `Reserva cancelada. Reembolsados ${resultado.data.importeReembolsado.toFixed(2)} €.` +
        (resultado.data.comisionAnulada ? " Comisión anulada." : "") +
        (resultado.data.franjaLiberada ? " Franja liberada." : "")
    );

    setPlanCancelacion(null);
    setIsModalOpen(false);
    await fetchData();
  };

  // CORREGIDO: Usamos LucideIcon en lugar de any
  const tabs: { id: TabId, label: string, icon: LucideIcon }[] = [
    { id: "pasajeros", label: "Pasajeros", icon: Users },
    { id: "tareas", label: "Tareas", icon: ClipboardList },
    { id: "extras", label: "Extras", icon: Gift },
    { id: "checklist", label: "Preparación", icon: ClipboardCheck },
    { id: "contrato", label: "Contrato", icon: FileText },
    { id: "incidencias", label: "Incidencias", icon: AlertTriangle },
    { id: "propinas", label: "Propinas", icon: Coins },
    { id: "cancelacion", label: "Cancelación", icon: AlertTriangle }
  ];

  // QR real (Bloque D, `0038`): solo con el contrato del capitán firmado se
  // codifica `reservas.checkin_token`; antes se muestra el aviso de pendiente.
  const checkinUrlReal =
    contratoCapitan && selectedRes?.checkin_token
      ? `${typeof window === "undefined" ? "" : window.location.origin}/checkin/${selectedRes.checkin_token}`
      : null;

  const acompanantesFirmados: { nombre: string; documento: string }[] = (() => {
    const valor = contratoCapitan?.acompanantes;
    if (!Array.isArray(valor)) return [];
    return valor.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const registro = item as Record<string, unknown>;
      const nombre = typeof registro.nombre === "string" ? registro.nombre.trim() : "";
      const documento = typeof registro.documento === "string" ? registro.documento.trim() : "";
      return nombre || documento ? [{ nombre, documento }] : [];
    });
  })();

  // 0059: ficha completa de una reserva histórica con todos los campos que se
  // extrajeron del PDF (agente, ocasión, IVA/combustible, bebidas, extras,
  // depósito/saldo, plazas, horario real, archivo origen…).
  const fichaHistorica = selectedRes?.es_historica ? (
    <div data-seccion-tour="ficha-historica" className="space-y-3">
      <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-amber-600">
        <History size={13} /> {t("reservas.ficha-historica")}
      </p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {parsearCamposNota(selectedRes.notas_especiales, selectedRes.notas_migracion).map((campo) => (
          <div key={campo.clave} className="bg-white/5 p-3 rounded-lg border border-white/10">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{campo.etiqueta}</p>
            <p className="text-sm text-white break-words">{campo.valor}</p>
          </div>
        ))}
      </div>
      <div className="bg-white/5 p-3 rounded-lg border border-white/10 text-xs text-slate-400 space-y-1">
        <p>{t("reservas.historica-ayuda")}</p>
        <p>
          {t("reservas.archivo-origen")}: {selectedRes.origen_registro} · {t("reservas.archivo-moneda")}: {selectedRes.moneda}
        </p>
      </div>
    </div>
  ) : null;

  return (
    <div className="space-y-6 relative">
      <PageHeaderNautico
        eyebrow="Itinerario"
        titulo="Reservas"
        subtitulo="Controla las salidas confirmadas y pendientes, en lista o calendario."
        icono={CalendarCheck}
        acciones={
          <div className="flex flex-wrap items-center gap-2">
            {accesoFlota?.modoFlota && (
              <>
                <button
                  type="button"
                  data-seccion-tour="abrir-importador"
                  onClick={() => setImportadorAbierto(true)}
                  className="btn-lux-ghost inline-flex items-center gap-2"
                >
                  <FileUp size={16} />
                  {t("reservas.importar-historico")}
                </button>
                <button
                  type="button"
                  data-seccion-tour="abrir-alta-manual"
                  onClick={() => setAltaManualAbierta(true)}
                  className="btn-lux inline-flex items-center gap-2"
                >
                  <CalendarPlus size={16} />
                  {t("reservas.nueva-reserva")}
                </button>
              </>
            )}
            {/* 0059: el archivo histórico solo se consulta en tabla, sin calendario. */}
            {vistaReservas === "operativas" && (
              <ToggleVistaItinerario vista={vista} onCambiar={setVista} tourId="reservas-toggle-vista" />
            )}
          </div>
        }
      />

      {error && <div className="bg-red-500/10 border border-red-500 text-red-500 p-4 rounded-lg">Error: {error}</div>}

      <CobroDepositoBroker reservas={reservasParaDeposito} onDeclarado={fetchData} />

      {/* 0059: vista y año — operativas del año elegido vs archivo histórico. */}
      <section
        data-seccion-tour="archivo-anual-reservas"
        className="surface lux-elevated rounded-2xl border border-slate-900/10 p-4 md:p-5"
      >
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-xl border border-slate-900/10 bg-white p-1">
            <button
              type="button"
              onClick={() => setVistaReservas("operativas")}
              className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-bold uppercase tracking-wider transition-colors ${
                vistaReservas === "operativas" ? "bg-slate-900 text-white" : "text-slate-500 hover:text-lux-ink"
              }`}
            >
              <CalendarCheck size={14} /> {t("reservas.vista-operativas")}
            </button>
            <button
              type="button"
              onClick={() => setVistaReservas("historicas")}
              className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-bold uppercase tracking-wider transition-colors ${
                vistaReservas === "historicas" ? "bg-amber-500 text-white" : "text-slate-500 hover:text-lux-ink"
              }`}
            >
              <History size={14} /> {t("reservas.vista-historicas")}
            </button>
          </div>

          {vistaReservas === "operativas" ? (
            <label className="ml-auto flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {t("reservas.anio")}
              <select
                value={anioOperativo}
                onChange={(e) => setAnioOperativo(e.target.value)}
                className="min-h-9 rounded-lg border border-slate-900/12 bg-white px-3 py-1.5 text-sm font-normal text-lux-ink outline-none focus:border-lux-sea"
              >
                {anios.operativos.map((anio) => (
                  <option key={anio} value={String(anio)}>{anio}</option>
                ))}
              </select>
            </label>
          ) : (
            <input
              type="search"
              value={busquedaArchivo}
              onChange={(e) => setBusquedaArchivo(e.target.value)}
              placeholder={t("reservas.buscar-historica")}
              className="ml-auto min-h-9 w-full max-w-sm rounded-lg border border-slate-900/12 bg-white px-3 py-1.5 text-sm text-lux-ink outline-none focus:border-lux-sea"
            />
          )}
        </div>

        {vistaReservas === "historicas" && (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                {t("reservas.anio-archivo")}
              </span>
              <button
                type="button"
                onClick={() => setAnioArchivo("todos")}
                className={`inline-flex min-h-8 items-center rounded-full border px-3 text-xs font-semibold transition-colors ${
                  anioArchivo === "todos"
                    ? "border-amber-500 bg-amber-50 text-amber-700"
                    : "border-slate-900/10 bg-white text-slate-500 hover:text-lux-ink"
                }`}
              >
                {t("reservas.todos-los-anios")}
              </button>
              {anios.archivo.map((anio) => (
                <button
                  key={anio}
                  type="button"
                  onClick={() => setAnioArchivo(String(anio))}
                  className={`inline-flex min-h-8 items-center rounded-full border px-3 text-xs font-semibold transition-colors ${
                    anioArchivo === String(anio)
                      ? "border-amber-500 bg-amber-50 text-amber-700"
                      : "border-slate-900/10 bg-white text-slate-500 hover:text-lux-ink"
                  }`}
                >
                  {anio}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-slate-500">
              {t("reservas.archivo-ayuda")} · {historicasVisibles.length} {t("reservas.archivo-reservas")}
            </p>
          </>
        )}
      </section>

      {vistaReservas === "historicas" ? (
        <div
          data-seccion-tour="archivo-historico-reservas"
          className="surface lux-elevated min-w-0 overflow-x-clip rounded-2xl"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse align-middle">
              <thead>
                <tr className="bg-slate-50 text-slate-500 text-sm border-b border-slate-900/8">
                  <th className="px-3 py-3 font-medium">{t("comun.cliente")}</th>
                  <th className="px-3 py-3 font-medium">{t("tabla.barco")}</th>
                  <th className="px-3 py-3 font-medium">{t("tabla.fecha")}</th>
                  <th className="px-3 py-3 font-medium">{t("tabla.total")}</th>
                  <th className="px-3 py-3 font-medium">{t("tabla.agente")}</th>
                  <th className="px-3 py-3 font-medium">{t("tabla.estado-estado")}</th>
                  <th className="px-3 py-3 font-medium text-right">{t("comunes.acciones")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {cargandoHistoricas ? (
                  <tr><td colSpan={7} className="px-6 py-8 text-center text-slate-400">{t("reservas.cargando-historicas")}</td></tr>
                ) : historicasVisibles.length === 0 ? (
                  <tr><td colSpan={7} className="px-6 py-8 text-center text-slate-400">{t("reservas.sin-historicas")}</td></tr>
                ) : (
                  historicasVisibles.map(({ reserva: r, ocasion, extras, deposito, saldo }) => {
                    const totalPrice = Number(r.total_price) || 0;
                    // 0061: el agente ya no se repite aquí; tiene su propia columna.
                    const resumenCliente = [ocasion ? `Ocasión: ${ocasion}` : null]
                      .filter(Boolean)
                      .join(" · ");
                    const resumenCobro = [
                      deposito ? `Depósito: ${deposito}` : null,
                      saldo ? `Saldo: ${saldo}` : null,
                    ].filter(Boolean).join(" · ");

                    return (
                      <tr key={r.id} className="hover:bg-white/5 transition-colors group">
                        <td data-label="Cliente" className="px-3 py-3 font-medium text-white">
                          <div className="flex flex-wrap items-center gap-2">
                            {r.clientes?.nombre} {r.clientes?.apellidos}
                            <span
                              title={t("reservas.historica-ayuda")}
                              className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-700"
                            >
                              <History size={10} /> {r.fecha.slice(0, 4)}
                            </span>
                          </div>
                          {resumenCliente && (
                            <span className="mt-1 block text-[11px] font-normal text-slate-400">{resumenCliente}</span>
                          )}
                        </td>
                        <td data-label="Barco" className="px-3 py-3 text-slate-300">
                          <span className="flex items-center gap-2">
                            <Anchor size={14} className="shrink-0 text-blue-400"/> {r.barcos?.nombre}
                          </span>
                          {extras && <span className="mt-1 block text-[11px] text-slate-500">Extras: {extras}</span>}
                        </td>
                        <td data-label="Fecha" className="px-3 py-3 text-slate-300">
                          {r.fecha} <br/><span className="text-xs text-slate-500">{r.clave_franja}</span>
                        </td>
                        <td data-label="Importe" className="px-3 py-3 text-slate-300 font-bold">
                          {totalPrice.toFixed(2)} €
                          {resumenCobro && (
                            <div className="text-[10px] text-slate-500 font-normal mt-1">{resumenCobro}</div>
                          )}
                        </td>
                        <td data-label={t("tabla.agente")} className="px-3 py-3">
                          {/* 0061: agente anotado en el PDF histórico (`agente: …`). */}
                          <AgenteBadge
                            agente={resolverAgente({
                              agenciaPropuestaId: r.propuestas?.agencia_id,
                              agenciaClienteId: r.clientes?.agencia_propietaria_id,
                              notas: [r.notas_especiales, r.notas_migracion],
                              empresasPropias: accesoFlota?.empresasPropias ?? [],
                              nombresEmpresas,
                            })}
                            tourId="agente-historica"
                          />
                        </td>
                        <td data-label="Estado" className="px-3 py-3">
                          <span className={`badge-lux ${
                            r.status === 'pagada' ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-400" :
                            r.status === 'confirmada' ? "border-blue-500/20 bg-blue-500/10 text-blue-400" :
                            "border-amber-500/20 bg-amber-500/10 text-amber-400"
                          }`}>
                            {etiquetaEstadoReserva(r.status)}
                          </span>
                        </td>
                        <td data-label={t("comunes.acciones")} className="px-3 py-3 text-right opacity-80 group-hover:opacity-100 transition-opacity">
                          <button data-tour-tab="detalle-historica" onClick={() => openDetailsModal(r)} className="text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 p-2 rounded-md transition-colors" title={t("reservas.ver-detalles")}>
                            <Eye size={16} />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : vista === "lista" ? (
        <div data-seccion-tour="tabla-reservas" className="surface lux-elevated min-w-0 overflow-x-clip rounded-2xl">
          <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse align-middle">
            <thead>
              <tr className="bg-slate-50 text-slate-500 text-sm border-b border-slate-900/8">
                <th className="px-3 py-3 font-medium">{t("comun.cliente")}</th>
                <th className="px-3 py-3 font-medium">{t("tabla.barco")}</th>
                <th className="px-3 py-3 font-medium">{t("tabla.fecha")}</th>
                <th className="px-3 py-3 font-medium">{t("tabla.total")}</th>
                <th className="px-3 py-3 font-medium">{t("tabla.agente")}</th>
                <th className="px-3 py-3 font-medium">{t("tabla.estado-estado")}</th>
                <th className="px-3 py-3 font-medium text-right">{t("comunes.acciones")}</th>
              </tr>
            </thead>
            <motion.tbody 
              variants={container} 
              initial="hidden" 
              animate="show" 
              className="divide-y divide-white/5"
            >
              {loading ? (
                <tr><td colSpan={7} className="px-6 py-8 text-center text-slate-400">{t("reservas.cargar-reservas")}</td></tr>
              ) : reservations.length === 0 ? (
                <tr><td colSpan={7} className="px-6 py-8 text-center text-slate-400">{t("comun.sin-reservas")}</td></tr>
              ) : (
                <AnimatePresence>
                  {reservations.map((r) => {
                    const totalPrice = Number(r.total_price) || 0;
                    const pagosDeEstaReserva = payments.filter(p => p.reserva_id === r.id && p.status === 'completado');
                    const totalPaid = pagosDeEstaReserva.reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0);
                    const pending = Math.round((totalPrice - totalPaid) * 100) / 100;

                    return (
                      <motion.tr 
                        key={r.id} 
                        variants={item}
                        className="hover:bg-white/5 transition-colors group"
                      >
                        <td data-label="Cliente" className="px-3 py-3 font-medium text-white">
                        <div className="flex flex-wrap items-center gap-2">
                          {r.clientes?.nombre} {r.clientes?.apellidos}
                          {accesoFlota?.modoFlota && (
                            <OrigenFlotaBadge
                              agenciaId={r.propuestas?.agencia_id}
                              empresasPropias={accesoFlota.empresasPropias}
                              nombresEmpresas={nombresEmpresas}
                              tourId="origen-reserva"
                            />
                          )}
                          {r.es_historica && (
                            <span
                              title={t("reservas.historica-ayuda")}
                              className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-700"
                            >
                              <History size={10} />
                              {t("reservas.historica")}
                            </span>
                          )}
                        </div>
                      </td>
                        <td data-label="Barco" className="px-3 py-3 text-slate-300 flex items-center gap-2">
                          <Anchor size={14} className="shrink-0 text-blue-400"/> {r.barcos?.nombre}
                        </td>
                        <td data-label="Fecha" className="px-3 py-3 text-slate-300">{r.fecha} <br/><span className="text-xs text-slate-500">{r.clave_franja}</span></td>
                        <td data-label="Importe" className="px-3 py-3 text-slate-300 font-bold">
                          {totalPrice.toFixed(2)} €
                          <div className="text-[10px] text-slate-500 font-normal mt-1">
                            {t("reservas.pagado")}: {totalPaid.toFixed(2)} | {t("reservas.faltan")}: {pending.toFixed(2)}
                          </div>
                        </td>
                        <td data-label={t("tabla.agente")} className="px-3 py-3">
                          {/* 0061: agente / responsable de la reserva. */}
                          <AgenteBadge
                            agente={resolverAgente({
                              agenciaPropuestaId: r.propuestas?.agencia_id,
                              agenciaClienteId: r.clientes?.agencia_propietaria_id,
                              notas: [r.notas_especiales, r.notas_migracion],
                              empresasPropias: accesoFlota?.empresasPropias ?? [],
                              nombresEmpresas,
                            })}
                            tourId="agente-reserva"
                          />
                        </td>
                        <td data-label="Estado" className="px-3 py-3">
                          <span className={`badge-lux ${
                            r.status === 'pagada' ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-400" : 
                            r.status === 'confirmada' ? "border-blue-500/20 bg-blue-500/10 text-blue-400" : 
                            "border-amber-500/20 bg-amber-500/10 text-amber-400"
                          }`}>
                            {etiquetaEstadoReserva(r.status)}
                          </span>
                        </td>
                        <td data-label={t("comunes.acciones")} className="px-3 py-3 text-right space-x-2 opacity-80 group-hover:opacity-100 transition-opacity">
                          <button data-tour-tab="detalle-reserva" onClick={() => openDetailsModal(r)} className="text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 p-2 rounded-md transition-colors" title={t("reservas.ver-detalles")}>
                            <Eye size={16} />
                          </button>
                          
                          {pending > 0.01 && totalPaid === 0 && (
                            <button data-seccion-tour="cobro-deposito" onClick={() => handleChargeDeposit(r)} disabled={processingId === r.id} className="text-white bg-blue-600/20 hover:bg-blue-600 text-blue-400 hover:text-white text-sm font-medium px-3 py-2 rounded-md transition-all disabled:opacity-50 flex items-center gap-1">
                              <CreditCard size={16} /> {t("comando.deposito")}
                            </button>
                          )}
                          
                          {pending > 0.01 && totalPaid > 0 && (
                            <button onClick={() => handleChargePending(r, pending)} disabled={processingId === r.id} className="text-white bg-emerald-600/20 hover:bg-emerald-600 text-emerald-400 hover:text-white text-sm font-medium px-3 py-2 rounded-md transition-all disabled:opacity-50 flex items-center gap-1">
                              <Banknote size={16} /> {t("boton.cobrar")} {pending.toFixed(2)} €
                            </button>
                          )}
                        </td>
                      </motion.tr>
                    );
                  })}
                </AnimatePresence>
              )}
            </motion.tbody>
          </table>
        </div>
      </div>
      ) : (
        <ItinerarioCalendar
          eventos={eventosItinerario}
          permitirImportes
          cargando={loading}
          tourId="itinerario-reservas"
          vacio="No hay reservas en este mes o semana."
        />
      )}

      <HistorialMovimientos limite={50} titulo={t("comisiones.historial-unificado")} />

      {isModalOpen && selectedRes && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="bg-[#0f172a]/95 backdrop-blur-2xl rounded-2xl border border-white/10 shadow-2xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex justify-between items-center p-5 md:p-6 border-b border-white/10 shrink-0 bg-white/5">
              <div>
                <h2 className="text-xl font-bold text-white tracking-tight">{t("reservas.detalles")}</h2>
                <p className="text-sm text-slate-400">{selectedRes.fecha} · {selectedRes.clave_franja}</p>
              </div>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-white transition-colors"><X size={24} /></button>
            </div>
            
            <div className="p-5 md:p-6 overflow-y-auto grid grid-cols-1 md:grid-cols-3 gap-6 custom-scrollbar">
              
              <div className="space-y-4">
                <div className="bg-white/5 p-4 rounded-xl border border-white/10">
                  <p className="text-xs text-slate-400 mb-1">Cliente</p>
                  <p className="font-bold text-white text-lg">{selectedRes.clientes?.nombre} {selectedRes.clientes?.apellidos}</p>
                  <p className="text-xs text-slate-400 mt-3 mb-1">Barco</p>
                  <p className="font-medium text-blue-400 flex items-center gap-2"><Anchor size={14}/> {selectedRes.barcos?.nombre}</p>
                  <p className="text-xs text-slate-400 mt-3 mb-1">{t("tabla.agente")}</p>
                  {/* 0061: agente / responsable también en la ficha de detalle. */}
                  <AgenteBadge
                    agente={resolverAgente({
                      agenciaPropuestaId: selectedRes.propuestas?.agencia_id,
                      agenciaClienteId: selectedRes.clientes?.agencia_propietaria_id,
                      notas: [selectedRes.notas_especiales, selectedRes.notas_migracion],
                      empresasPropias: accesoFlota?.empresasPropias ?? [],
                      nombresEmpresas,
                    })}
                    tourId="agente-detalle-reserva"
                  />
                </div>
                {!selectedRes.es_historica && (
                <div data-seccion-tour="pase-qr" className="bg-white p-4 rounded-xl flex flex-col items-center justify-center shadow-inner">
                  {contratoCapitan && checkinUrlReal ? (
                    <>
                      <Image src={`https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(checkinUrlReal)}`} alt="QR" width={128} height={128} className="w-32 h-32" />
                      <p className="text-xs text-center text-slate-800 font-bold mt-2 flex items-center gap-1"><QrCode size={14}/> Check-in QR</p>
                      <p className="text-[11px] text-center text-slate-600 mt-1">
                        Contrato firmado por {contratoCapitan.titular_nombre} · Capitán: {contratoCapitan.capitan_nombre}
                      </p>
                      {acompanantesFirmados.length > 0 ? (
                        <ul className="text-[11px] text-slate-500 mt-1 space-y-0.5 text-center">
                          {acompanantesFirmados.map((acompanante, indice) => (
                            <li key={`${acompanante.nombre}-${indice}`}>
                              {acompanante.nombre}{acompanante.documento ? ` · ${acompanante.documento}` : ""}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <p className="text-xs text-center text-amber-700 font-bold flex items-center gap-1"><AlertTriangle size={14}/> Pendiente de firma</p>
                      <p className="text-[11px] text-center text-slate-600 mt-1">
                        El QR se desbloquea cuando el cliente firma el contrato a nombre del capitán en su portal.
                      </p>
                    </>
                  )}
                </div>
                )}
              </div>

              <div className="md:col-span-2 flex flex-col h-full">
                {selectedRes.es_historica ? (
                  fichaHistorica
                ) : (
                <>
                
                <div className="flex gap-2 mb-4 border-b border-white/10 pb-2 overflow-x-auto custom-scrollbar">
                  {tabs.map(tab => {
                    const Icon = tab.icon;
                    const isActive = activeTab === tab.id;
                    return (
                      <button 
                        key={tab.id}
                        data-tour-tab={`reserva-${tab.id}`}
                        onClick={() => setActiveTab(tab.id)}
                        className={`px-3 py-2 text-sm font-medium whitespace-nowrap rounded-t-lg transition-colors flex items-center gap-2 ${
                          isActive ? "text-blue-400 border-b-2 border-blue-400 bg-white/5" : "text-slate-400 hover:text-white hover:bg-white/5"
                        }`}
                      >
                        <Icon size={16} /> {tab.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar">
                  
                  {activeTab === "pasajeros" && (
                    <div className="flex flex-col h-full">
                      <div className="flex-1 space-y-2 mb-4">
                        {passengers.length === 0 ? <p className="text-sm text-slate-500 italic">No hay pasajeros.</p> : passengers.map(p => (
                          <div key={p.id} className="flex justify-between bg-white/5 p-3 rounded-lg border border-white/10 text-sm">
                            <div><p className="text-white font-medium">{p.first_name} {p.last_name}</p><p className="text-xs text-slate-400">{p.document_id || "Sin documento"}</p></div>
                          </div>
                        ))}
                      </div>
                      <form onSubmit={handleAddPassenger} className="bg-white/5 p-4 rounded-xl border border-white/10 space-y-3 mt-auto">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input type="text" required placeholder="Nombre" value={pFirstName} onChange={e => setPFirstName(e.target.value)} className="bg-white text-lux-ink px-3 py-2 rounded-md text-sm border border-white/10 outline-none focus:border-blue-500" />
                          <input type="text" required placeholder="Apellido" value={pLastName} onChange={e => setPLastName(e.target.value)} className="bg-white text-lux-ink px-3 py-2 rounded-md text-sm border border-white/10 outline-none focus:border-blue-500" />
                        </div>
                        <input type="text" placeholder="DNI / Pasaporte" value={pDocument} onChange={e => setPDocument(e.target.value)} className="w-full bg-white text-lux-ink px-3 py-2 rounded-md text-sm border border-white/10 outline-none focus:border-blue-500" />
                        <button type="submit" disabled={savingPassenger} className="w-full bg-blue-600 hover:bg-blue-500 text-white font-medium py-2 rounded-md text-sm transition-colors flex items-center justify-center gap-1">
                          <Plus size={16} /> Añadir Pasajero
                        </button>
                      </form>
                    </div>
                  )}

                  {activeTab === "tareas" && (
                    <div className="flex flex-col h-full">
                      <div className="flex-1 space-y-2 mb-4">
                        {tasks.length === 0 ? <p className="text-sm text-slate-500 italic">No hay tareas.</p> : tasks.map(t => (
                          <div key={t.id} className="flex justify-between items-center bg-white/5 p-3 rounded-lg border border-white/10 text-sm">
                            <div className="flex items-center gap-3">
                              <input type="checkbox" checked={t.status === 'completada'} onChange={() => handleToggleTask(t.id, t.status)} className="w-4 h-4 cursor-pointer accent-blue-500" />
                              <p className={`font-medium ${t.status === 'completada' ? 'line-through text-slate-500' : 'text-white'}`}>{t.description}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                      <form onSubmit={handleAddTask} className="bg-white/5 p-4 rounded-xl border border-white/10 space-y-3 mt-auto">
                        <input type="text" required placeholder="Ej: Comprar hielo" value={taskDesc} onChange={e => setTaskDesc(e.target.value)} className="w-full bg-white text-lux-ink px-3 py-2 rounded-md text-sm border border-white/10 outline-none focus:border-blue-500" />
                        <button type="submit" disabled={savingTask} className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-medium py-2 rounded-md text-sm transition-colors flex items-center justify-center gap-1">
                          <Plus size={16} /> Añadir Tarea
                        </button>
                      </form>
                    </div>
                  )}

                  {activeTab === "extras" && (
                    <div className="flex flex-col h-full">
                      <div className="flex-1 space-y-2 mb-4">
                        <p className="text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Extras en esta reserva:</p>
                        {selectedExtras.length === 0 ? <p className="text-sm text-slate-500 italic">No hay extras añadidos.</p> : selectedExtras.map(se => {
                          const nombreExtra = catalogExtras.find(c => c.id === se.referencia_id)?.name || "Extra";
                          return (
                            <div key={se.id} className="flex justify-between items-center bg-white/5 p-3 rounded-lg border border-white/10 text-sm">
                              <p className="text-white font-medium">{nombreExtra} <span className="text-emerald-400 font-bold">({se.importe} €)</span></p>
                              <button onClick={() => handleRemoveExtraFromRes(se.id, se.importe)} className="text-red-400 hover:text-red-300 p-1"><Trash2 size={16}/></button>
                            </div>
                          );
                        })}
                      </div>
                      <div className="bg-white/5 p-4 rounded-xl border border-white/10 mt-auto">
                        <p className="text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Añadir extra:</p>
                        <div className="grid grid-cols-1 gap-2 max-h-32 overflow-y-auto pr-2 custom-scrollbar">
                          {catalogExtras.map(ce => (
                            <div key={ce.id} className="flex justify-between items-center bg-[#0f172a] p-2 rounded-md border border-white/10 text-sm">
                              <span className="text-white">{ce.name} - {ce.price} €</span>
                              <button onClick={() => handleAddExtraToRes(ce)} disabled={savingExtra} className="bg-blue-600/20 text-blue-400 hover:bg-blue-600 hover:text-white px-2 py-1 rounded text-xs font-medium transition-colors disabled:opacity-50">+ Añadir</button>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {activeTab === "checklist" && (
                    <div className="space-y-3">
                      <p className="text-xs text-slate-400 leading-snug">
                        Checklist del día anterior: incluidos de serie del barco y extras de la reserva
                        (añádelos en la pestaña Extras). La tripulación asignada marca cada ítem con su
                        nombre y la hora; queda registrado aunque la reserva se cancele.
                      </p>
                      <ChecklistReserva reservaId={selectedRes.id} oscura tourId="checklist-reserva" />
                      <p className="text-xs text-slate-500 italic">
                        Si no aparece nada: el barco aún no tiene incluidos definidos o la reserva no
                        tiene extras. Define los incluidos en Flota → Editar barco.
                      </p>
                    </div>
                  )}

                  {activeTab === "contrato" && (
                    <div className="flex flex-col h-full">
                      {contract?.status === 'firmado' ? (
                        <div className="bg-emerald-500/10 border border-emerald-500/30 p-4 rounded-xl mb-4 text-center">
                          <p className="text-emerald-400 font-bold text-lg mb-1 flex items-center justify-center gap-1"><CheckCircle2 size={18}/> Contrato Firmado</p>
                          <p className="text-sm text-slate-300">Por: <strong>{contract.signed_by}</strong> el {new Date(contract.signed_at!).toLocaleDateString()}</p>
                        </div>
                      ) : (
                        <div className="bg-amber-500/10 border border-amber-500/30 p-4 rounded-xl mb-4 text-center">
                          <p className="text-amber-400 font-bold flex items-center justify-center gap-1"><AlertTriangle size={18}/> Pendiente de Firma</p>
                        </div>
                      )}

                      <div className="bg-white text-slate-800 p-6 rounded-lg text-sm shadow-inner overflow-y-auto max-h-[30vh] mb-4">
                        <h3 className="font-bold text-lg mb-4 text-center">CONTRATO DE ALQUILER</h3>
                        <p className="mb-2"><strong>Cliente:</strong> {selectedRes.clientes?.nombre} {selectedRes.clientes?.apellidos}</p>
                        <p className="mb-2"><strong>Barco:</strong> {selectedRes.barcos?.nombre}</p>
                        <p className="mb-4"><strong>Fecha:</strong> {selectedRes.fecha} · {selectedRes.clave_franja}</p>
                        <p className="text-xs text-justify mt-4">El cliente acepta las condiciones de navegación y se compromete al cuidado de la embarcación. El capitán tiene la autoridad final por motivos de seguridad.</p>
                        {contract?.status === 'firmado' && (
                          <div className="mt-8 border-t border-slate-300 pt-4">
                            <p className="text-xs text-slate-500">Firma del cliente:</p>
                            <p className="text-2xl mt-2" style={{ fontFamily: 'cursive', color: 'blue' }}>{contract.signed_by}</p>
                          </div>
                        )}
                      </div>

                      {!contract || contract.status !== 'firmado' ? (
                        <div className="bg-white/5 p-4 rounded-xl border border-white/10 mt-auto">
                          <input type="text" value={signatureName} onChange={(e) => setSignatureName(e.target.value)} placeholder="Escribe el nombre completo" className="w-full bg-white text-lux-ink px-3 py-2 rounded-md text-sm border border-white/10 outline-none mb-3 focus:border-blue-500" />
                          <button onClick={handleSignContract} disabled={signingContract} className="w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-2 rounded-md transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                            {signingContract ? "Firmando..." : <><PenTool size={16}/> Firmar Contrato</>}
                          </button>
                        </div>
                      ) : (
                        <button onClick={() => window.print()} className="w-full bg-white/10 hover:bg-white/20 text-white font-bold py-2 rounded-md transition-colors mt-auto flex items-center justify-center gap-2">
                          <Printer size={16}/> Imprimir / Guardar PDF
                        </button>
                      )}
                    </div>
                  )}

                  {activeTab === "incidencias" && (
                    <div className="flex flex-col h-full">
                      <div className="flex-1 space-y-2 mb-4">
                        {incidents.length === 0 ? <p className="text-sm text-slate-500 italic">No hay incidencias reportadas.</p> : incidents.map(i => (
                          <div key={i.id} className={`p-3 rounded-lg border text-sm flex justify-between items-center ${i.status === 'resuelta' ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-red-500/10 border-red-500/30'}`}>
                            <div>
                              <p className={`font-medium ${i.status === 'resuelta' ? 'text-slate-400 line-through' : 'text-white'}`}>{i.description}</p>
                              <span className="text-[10px] font-bold uppercase tracking-wider opacity-70">{i.status}</span>
                            </div>
                            {i.status !== 'resuelta' && (
                              <button onClick={() => handleResolveIncident(i.id)} className="bg-emerald-600 hover:bg-emerald-500 text-white px-2 py-1 rounded text-xs font-bold flex items-center gap-1">
                                <Check size={12}/> Resolver
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                      <form onSubmit={handleAddIncident} className="bg-white/5 p-4 rounded-xl border border-white/10 space-y-3 mt-auto">
                        <input type="text" required placeholder="Ej: Falta una toalla..." value={incidentDesc} onChange={e => setIncidentDesc(e.target.value)} className="w-full bg-white text-lux-ink px-3 py-2 rounded-md text-sm border border-white/10 outline-none focus:border-blue-500" />
                        <button type="submit" disabled={savingIncident} className="w-full bg-red-600 hover:bg-red-500 text-white font-medium py-2 rounded-md text-sm transition-colors flex items-center justify-center gap-1">
                          <AlertTriangle size={16} /> Reportar Incidencia
                        </button>
                      </form>
                    </div>
                  )}

                  {activeTab === "propinas" && (
                    <div className="flex flex-col h-full">
                      <div className="flex-1 space-y-2 mb-4">
                        {tips.length === 0 ? <p className="text-sm text-slate-500 italic">No hay propinas registradas.</p> : tips.map(t => (
                          <div key={t.id} className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 flex justify-between items-center text-sm">
                            <p className="text-white font-medium">{t.notas || "Propina general"}</p>
                            <p className="text-emerald-400 font-bold text-lg">{Number(t.importe).toFixed(2)} €</p>
                          </div>
                        ))}
                      </div>
                      <form onSubmit={handleAddTip} className="bg-white/5 p-4 rounded-xl border border-white/10 space-y-3 mt-auto">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input type="number" required min="0" step="0.01" placeholder="Importe (€)" value={tipAmount} onChange={e => setTipAmount(e.target.value)} className="bg-white text-lux-ink px-3 py-2 rounded-md text-sm border border-white/10 outline-none focus:border-blue-500" />
                          <input type="text" placeholder="Nota (opcional)" value={tipNotes} onChange={e => setTipNotes(e.target.value)} className="bg-white text-lux-ink px-3 py-2 rounded-md text-sm border border-white/10 outline-none focus:border-blue-500" />
                        </div>
                        <button type="submit" disabled={savingTip} className="w-full bg-amber-600 hover:bg-amber-500 text-white font-medium py-2 rounded-md text-sm transition-colors flex items-center justify-center gap-1">
                          <Coins size={16} /> Registrar Propina
                        </button>
                      </form>
                    </div>
                  )}

                  {activeTab === "cancelacion" && (
                    <div data-seccion-tour="cancelacion-reserva" className="space-y-4">
                      {selectedRes.status === "cancelada" ? (
                        <div className="bg-red-500/10 border border-red-500/30 p-4 rounded-xl text-sm">
                          <p className="text-red-300 font-bold">Reserva cancelada</p>
                          <p className="text-slate-300 mt-1">
                            {selectedRes.motivo_cancelacion ?? "Sin motivo registrado"}
                          </p>
                          {selectedRes.cancelada_el && (
                            <p className="text-xs text-slate-500 mt-1">
                              {new Date(selectedRes.cancelada_el).toLocaleString()}
                            </p>
                          )}
                        </div>
                      ) : (
                        <>
                          <div className="bg-white/5 p-4 rounded-xl border border-white/10 space-y-3">
                            <p className="text-xs text-slate-400 font-bold uppercase">¿Quién cancela?</p>
                            <select
                              value={motivoCancelacion}
                              onChange={(e) => {
                                setMotivoCancelacion(e.target.value as MotivoCancelacion);
                                setPlanCancelacion(null);
                              }}
                              className="w-full bg-white text-lux-ink px-3 py-2 rounded-md text-sm border border-white/10 outline-none focus:border-blue-500"
                            >
                              <option value="armador">Armador · reembolso íntegro (tasa incluida)</option>
                              <option value="agencia">Agencia · política de cancelación</option>
                              <option value="fuerza_mayor">Fuerza mayor · según política</option>
                              <option value="cliente">Cliente · política de cancelación</option>
                            </select>
                            <input
                              type="text"
                              placeholder="Detalle del motivo (opcional)"
                              value={detalleCancelacion}
                              onChange={(e) => setDetalleCancelacion(e.target.value)}
                              className="w-full bg-white text-lux-ink px-3 py-2 rounded-md text-sm border border-white/10 outline-none focus:border-blue-500"
                            />
                            <button
                              type="button"
                              onClick={handlePrevisualizarCancelacion}
                              disabled={calculandoCancelacion}
                              className="w-full bg-white/10 hover:bg-white/20 text-white font-medium py-2 rounded-md text-sm disabled:opacity-50"
                            >
                              {calculandoCancelacion ? "Calculando..." : "Calcular reembolso"}
                            </button>
                          </div>

                          {planCancelacion ? (
                            <div className="bg-white/5 p-4 rounded-xl border border-white/10 space-y-3 text-sm">
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <p className="text-[10px] text-slate-500 uppercase font-bold">Días</p>
                                  <p className="text-white">{planCancelacion.diasRestantes}</p>
                                </div>
                                <div>
                                  <p className="text-[10px] text-slate-500 uppercase font-bold">
                                    Reembolso
                                  </p>
                                  <p className="text-emerald-400 font-bold">
                                    {planCancelacion.porcentaje} %
                                  </p>
                                </div>
                                <div>
                                  <p className="text-[10px] text-slate-500 uppercase font-bold">
                                    Pagado
                                  </p>
                                  <p className="text-white">
                                    {planCancelacion.importePagado.toFixed(2)} €
                                  </p>
                                </div>
                                <div>
                                  <p className="text-[10px] text-slate-500 uppercase font-bold">
                                    A devolver
                                  </p>
                                  <p className="text-emerald-400 font-bold">
                                    {planCancelacion.importeReembolso.toFixed(2)} €
                                  </p>
                                </div>
                              </div>

                              {planCancelacion.incluyeTasa && (
                                <p className="text-xs text-emerald-300">
                                  Incluye la tasa de 20 € (refund_application_fee).
                                </p>
                              )}

                              {planCancelacion.pagos.length === 0 && (
                                <p className="text-xs text-amber-400">
                                  Sin pagos completados: se cancelará sin reembolso.
                                </p>
                              )}

                              {planCancelacion.tramos.length > 0 && (
                                <div className="text-xs text-slate-400">
                                  <p className="font-bold text-slate-300">Tramos de la política</p>
                                  {planCancelacion.tramos.map((tramo) => (
                                    <p key={tramo.diasAntes}>
                                      ≥ {tramo.diasAntes} días · {tramo.porcentaje} %
                                    </p>
                                  ))}
                                </div>
                              )}

                              {planCancelacion.textoPolitica && (
                                <p className="text-[11px] text-slate-500 leading-snug">
                                  {planCancelacion.textoPolitica}
                                </p>
                              )}

                              <button
                                type="button"
                                onClick={handleCancelarReserva}
                                disabled={cancelando}
                                className="w-full bg-red-600 hover:bg-red-500 text-white font-bold py-2 rounded-md disabled:opacity-50 flex items-center justify-center gap-2"
                              >
                                <AlertTriangle size={16} />
                                {cancelando ? "Cancelando..." : "Cancelar y reembolsar"}
                              </button>
                            </div>
                          ) : null}
                        </>
                      )}
                    </div>
                  )}

                </div>
                </>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}

      {/* 0068: confirmación de cobro con diálogo propio (sin `window.confirm`). */}
      <ModalConfirmarCobro
        abierto={cobroPendiente !== null}
        titulo={
          cobroPendiente?.tipo === "deposito"
            ? t("cobro.titulo-deposito")
            : t("cobro.titulo-saldo")
        }
        detalle={
          cobroPendiente?.tipo === "deposito"
            ? t("cobro.detalle-deposito")
            : t("cobro.detalle-saldo")
        }
        importe={cobroPendiente?.importe ?? 0}
        moneda={cobroPendiente?.reserva.moneda ?? "EUR"}
        enviando={enviandoCobro}
        textoConfirmar={t("cobro.confirmar")}
        onCancelar={cerrarCobro}
        onConfirmar={confirmarCobro}
        tourId="modal-cobro"
      />

      {accesoFlota?.modoFlota && (
        <>
          <ImportadorReservasHistoricas
            abierto={importadorAbierto}
            onCerrar={() => setImportadorAbierto(false)}
            onImportado={async () => {
              await fetchData();
              if (vistaReservas === "historicas") await fetchHistoricas();
            }}
          />
          <AltaReservaManual
            abierto={altaManualAbierta}
            onCerrar={() => setAltaManualAbierta(false)}
            onCreada={fetchData}
          />
        </>
      )}
    </div>
  );
}