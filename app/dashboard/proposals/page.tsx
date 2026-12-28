"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import Link from "next/link";
import { createClient } from "@/utils/client";
import type { Database } from "@/utils/database.types";
import ChatModal from "./components/ChatModal";
import PresentacionFlota from "./components/PresentacionFlota";
import ConfirmDialog from "../components/ConfirmDialog";
import { toast } from "sonner"; 
import { Plus, MessageSquare, Link2, Trash2, X, Info, Lock, Clock, Unlock, Ship, FileText, Repeat, AlertTriangle } from "lucide-react"; 
import PageHeaderNautico from "../components/PageHeaderNautico";
import { useIdioma } from "../components/IdiomaProvider";
import { motion, AnimatePresence } from "framer-motion";
import { findApplicableRate, calculateFinalPrice, Rate } from "@/utils/pricing";
import { crearPropuesta } from "@/app/actions/registros";
import { consultarComisionAcuerdo } from "@/app/actions/empresa";
import { consultarAcuerdoBarco } from "@/app/actions/acuerdos";
import { obtenerAccesoFichaVip, obtenerAccesoVisibilidadFlota, obtenerAccesoWhatsapp } from "@/app/actions/sesion";
import OrigenFlotaBadge from "../components/OrigenFlotaBadge";
import AgenteBadge from "../components/AgenteBadge";
import { resolverAgente } from "@/utils/agente";
import { mapaNombresEmpresas, propuestaEstaActiva } from "@/utils/origen-flota";
import type { AccesoVisibilidadFlota } from "@/utils/sesion";
import { digitosWhatsapp } from "@/utils/whatsapp-comercial";
import { crearTbc, liberarTbc, consultarBarcosDisponibles } from "@/app/actions/disponibilidad";
import { consultarFranjasDisponibles } from "@/app/actions/franjas";
import { FRANJAS_POR_DEFECTO, formatearClaveFranja, ordenarFranjasPorHora, type FranjaHoraria } from "@/utils/franjas";

type Row<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];

type Client = Pick<Row<"clientes">, "id" | "nombre" | "apellidos">;
type Boat = Pick<Row<"barcos">, "id" | "nombre"> & { imagenes?: string[] | null };
type Proposal = Row<"propuestas"> & {
  clientes: { nombre: string; apellidos: string; phone: string | null } | null;
  barcos: { nombre: string } | null;
};

/** Última reserva del cliente: base para «Repetir última reserva» (Bloque 2). */
type UltimaReserva = {
  clienteId: string;
  reservaId: string;
  barcoId: string | null;
  fecha: string;
  claveFranja: string;
  precioBase: number;
  margen: number;
};

const isOverlapping = (slot1: string, slot2: string) => {
  const getTimes = (slot: string) => {
    const match = slot.match(/(\d{2}:\d{2})-(\d{2}:\d{2})/);
    return match ? { start: match[1], end: match[2] } : null;
  };
  const t1 = getTimes(slot1);
  const t2 = getTimes(slot2);
  if (!t1 || !t2) return false;
  return t1.start < t2.end && t2.start < t1.end;
};

// Clave usada para casar una propuesta con su TBC en `disponibilidad`.
const tbcKey = (barcoId: string | null, fecha: string, claveFranja: string) =>
  `${barcoId ?? ""}|${fecha}|${claveFranja}`;

const formatHora = (iso: string) =>
  new Date(iso).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });

// VARIANTES PARA LA ANIMACIÓN EN CASCADA
const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.05 } }
};

const item = {
  hidden: { opacity: 0, x: -20 },
  show: { opacity: 1, x: 0 }
};

export default function ProposalsPage() {
  const { t } = useIdioma();
  const etiquetaEstadoPropuesta = (estado: string | null): string => {
    switch (estado) {
      case "aceptada": return t("estado.aceptada");
      case "rechazada": return t("estado.rechazada");
      case "borrador": return t("estado.borrador");
      case "pendiente": return t("estado.pendiente");
      case "convertido": return t("estado.convertido");
      default: return estado ?? "";
    }
  };
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [boats, setBoats] = useState<Boat[]>([]);
  const [rates, setRates] = useState<Rate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});

  // 0049: visión global de flota (armador puro o admin). Con `modoFlota` la
  // lista incluye las propuestas de las agencias colaboradoras, se etiqueta el
  // origen y aparece el filtro rápida Activas / Todas.
  const [accesoFlota, setAccesoFlota] = useState<AccesoVisibilidadFlota | null>(null);
  const [nombresEmpresas, setNombresEmpresas] = useState<Record<string, string>>({});
  const [filtroPropuestas, setFiltroPropuestas] = useState<"activas" | "todas">("todas");

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmConfig, setConfirmConfig] = useState({ title: "", message: "", action: () => {} });

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedClient, setSelectedClient] = useState("");
  const [selectedBoat, setSelectedBoat] = useState("");
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [timeSlot, setTimeSlot] = useState("");
  const [price, setPrice] = useState("");
  const [margen, setMargen] = useState("");
  // 0053: multimoneda EUR/USD/GBP (Stripe cobra en minúsculas).
  const [moneda, setMoneda] = useState<"EUR" | "USD" | "GBP">("EUR");
  const [saving, setSaving] = useState(false);

  // «Repetir última reserva» (Bloque 2): precio base y margen de la última
  // reserva del cliente seleccionado. `precioForzado` evita que el cálculo por
  // tarifas sobrescriba el precio base heredado.
  const [ultimaReserva, setUltimaReserva] = useState<UltimaReserva | null>(null);
  const [precioForzado, setPrecioForzado] = useState<number | null>(null);

  // Comisión interna del acuerdo vigente (agencia activa ↔ armador del barco):
  // vista previa solo para el agente, nunca para `/client/[id]`.
  const [comisionAcuerdo, setComisionAcuerdo] = useState<{
    barcoId: string;
    pctComision: number | null;
  } | null>(null);

  // Acuerdo firmado por ambas partes: la RPC `reservar_tbc` lo exige a la agencia
  // cuando el barco es de otro armador (0047). Aviso previo antes de crear.
  const [acuerdoBarco, setAcuerdoBarco] = useState<{
    barcoId: string;
    requiereFirma: boolean;
    firmado: boolean;
  } | null>(null);

  const [appliedRateInfo, setAppliedRateInfo] = useState<string | null>(null);

  const [blockedSlots, setBlockedSlots] = useState<string[]>([]);
  const [checkingAvailability, setCheckingAvailability] = useState(false);
  const [tbcPorFranja, setTbcPorFranja] = useState<Record<string, { id: string; expiresAt: string | null }>>({});
  const [availableBoatIds, setAvailableBoatIds] = useState<Set<string> | null>(null);
  const [franjas, setFranjas] = useState<FranjaHoraria[]>(FRANJAS_POR_DEFECTO);

  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatProposal, setChatProposal] = useState<{id: string, name: string} | null>(null);

  // Brief v1.0: la ficha PDF white-label solo existe para la agencia VIP (y el
  // admin como vista previa). El botón se pinta solo si el servidor lo confirma.
  const [puedeFichaVip, setPuedeFichaVip] = useState(false);

  // Bloque E: chat de WhatsApp dentro de Propuestas. Mismo permiso que la
  // bandeja (Joel VIP, Marc y admin); el agente simple no ve el botón.
  const [puedeChatWhatsapp, setPuedeChatWhatsapp] = useState(false);
  const [empresaWhatsappId, setEmpresaWhatsappId] = useState<string | null>(null);

  const supabase = useMemo(() => createClient(), []);

  // No leídos por propuesta: se cruza el teléfono (normalizado a dígitos
  // internacionales) del cliente con `whatsapp_conversaciones` de la empresa
  // activa.
  const fetchUnreadCounts = useCallback(
    async (empresaId: string | null, lista: Proposal[]) => {
      if (!empresaId) {
        setUnreadCounts({});
        return;
      }
      const { data: convs } = await supabase
        .from("whatsapp_conversaciones")
        .select("telefono_cliente, no_leidos")
        .eq("empresa_id", empresaId);
      const porTelefono = new Map<string, number>();
      (convs ?? []).forEach((conv) => {
        const pendientes = conv.no_leidos ?? 0;
        if (pendientes > 0) porTelefono.set(conv.telefono_cliente, pendientes);
      });
      const map: Record<string, number> = {};
      lista.forEach((p) => {
        const telefono = digitosWhatsapp(p.clientes?.phone ?? null);
        if (!telefono) return;
        const pendientes = porTelefono.get(telefono);
        if (pendientes) map[p.id] = pendientes;
      });
      setUnreadCounts(map);
    },
    [supabase]
  );

  const fetchData = useCallback(async () => {
    try {
      const [propRes, cliRes, boatRes, ratesRes, tbcRes, accesoWhatsapp, accesoFlotaActual, empRes] = await Promise.all([
        supabase.from("propuestas").select(`*, clientes (nombre, apellidos, phone), barcos (nombre)`).order("created_at", { ascending: false }),
        supabase.from("clientes").select("id, nombre, apellidos"),
        supabase.from("barcos").select("id, nombre, imagenes").eq("es_historico", false),
        supabase.from("tarifas").select(`*, temporadas (name, start_date, end_date)`),
        supabase
          .from("disponibilidad")
          .select("id, barco_id, fecha, clave_franja, expires_at")
          .eq("estado", "tbc")
          .gte("fecha", new Date().toISOString().split("T")[0]),
        obtenerAccesoWhatsapp(),
        obtenerAccesoVisibilidadFlota(),
        // 0049: nombres de las agencias colaboradoras para la pastilla de origen.
        // La RLS (`empresas_colaboradora_flota_select`) solo devuelve las empresas
        // con acuerdo o actividad en la flota del armador; viaja en la misma ronda.
        supabase.from("empresas").select("id, nombre"),
      ]);

      setAccesoFlota(accesoFlotaActual);
      // 0061: el nombre de la empresa también se usa como agente de la propuesta.
      setNombresEmpresas(mapaNombresEmpresas(empRes.data));

      if (propRes.error) setError(propRes.error.message);
      else setProposals(propRes.data || []);

      if (cliRes.data) setClients(cliRes.data);
      if (boatRes.data) setBoats(boatRes.data);
      if (ratesRes.data) setRates(ratesRes.data as Rate[]);

      const tbcMap: Record<string, { id: string; expiresAt: string | null }> = {};
      (tbcRes.data || []).forEach((t) => {
        tbcMap[tbcKey(t.barco_id, t.fecha, t.clave_franja)] = { id: t.id, expiresAt: t.expires_at };
      });
      setTbcPorFranja(tbcMap);

      setPuedeChatWhatsapp(accesoWhatsapp.puedeVer);
      setEmpresaWhatsappId(accesoWhatsapp.empresaId);
      await fetchUnreadCounts(accesoWhatsapp.empresaId, propRes.data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar propuestas");
    } finally {
      setLoading(false);
    }
  }, [supabase, fetchUnreadCounts]);

  useEffect(() => {
    let isMounted = true;
    const load = async () => { if (isMounted) await fetchData(); };
    const timer = setTimeout(load, 0);
    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [fetchData]);

  const refrescarNoLeidos = useCallback(() => {
    if (!puedeChatWhatsapp) return;
    void fetchUnreadCounts(empresaWhatsappId, proposals);
  }, [empresaWhatsappId, fetchUnreadCounts, puedeChatWhatsapp, proposals]);

  // Brief v1.0: acceso a la ficha PDF white-label VIP (agencia vip o admin).
  useEffect(() => {
    let isMounted = true;
    const cargarAccesoFicha = async () => {
      const acceso = await obtenerAccesoFichaVip();
      if (isMounted) setPuedeFichaVip(acceso.puedeVer);
    };
    cargarAccesoFicha();
    return () => { isMounted = false; };
  }, []);

  // Franjas reales del armador del barco (catálogo de plataforma como respaldo).
  useEffect(() => {
    let isMounted = true;
    if (!isModalOpen || !selectedBoat) {
      const timer = setTimeout(() => {
        if (isMounted) setFranjas(ordenarFranjasPorHora(FRANJAS_POR_DEFECTO));
      }, 0);
      return () => { isMounted = false; clearTimeout(timer); };
    }
    const cargarFranjas = async () => {
      // Con la fecha, el servidor resuelve el tramo de temporada vigente
      // (temporada_tramos 2027): si hay tramo, sus franjas sustituyen al
      // catálogo general de 6 franjas.
      const resultado = await consultarFranjasDisponibles({ barcoId: selectedBoat, fecha: date });
      if (!isMounted) return;
      const lista = resultado.ok && resultado.data.length > 0 ? resultado.data : FRANJAS_POR_DEFECTO;
      setFranjas(ordenarFranjasPorHora(lista));
    };
    cargarFranjas();
    return () => { isMounted = false; };
  }, [isModalOpen, selectedBoat, date]);

  useEffect(() => {
    let isMounted = true;
    if (!isModalOpen || !selectedBoat || !date) {
      const timer = setTimeout(() => { if (isMounted) setBlockedSlots([]); }, 0);
      return () => clearTimeout(timer);
    }
    const checkAvailability = async () => {
      setTimeout(() => { if (isMounted) setCheckingAvailability(true); }, 0);
      const [availRes, propRes] = await Promise.all([
        supabase.from("disponibilidad").select("clave_franja").eq("barco_id", selectedBoat).eq("fecha", date),
        supabase.from("propuestas").select("clave_franja").eq("barco_id", selectedBoat).eq("fecha", date).neq("status", "rechazada")
      ]);
      if (!isMounted) return;
      const occupiedData = [...(availRes.data || []).map(a => a.clave_franja), ...(propRes.data || []).map(p => p.clave_franja)];
      const blocked = franjas
        .filter((franja) => occupiedData.some((dbSlot) => isOverlapping(franja.clave, dbSlot)))
        .map((franja) => franja.clave);
      setBlockedSlots(blocked);
      setCheckingAvailability(false);
      setTimeSlot((prev) => blocked.includes(prev) ? "" : prev);
    };
    checkAvailability();
    return () => { isMounted = false; };
  }, [isModalOpen, selectedBoat, date, supabase, franjas]);

  // Flota autorizada por los acuerdos de la agencia y libre para la franja.
  useEffect(() => {
    let isMounted = true;
    if (!isModalOpen || !date || !timeSlot) {
      const timer = setTimeout(() => { if (isMounted) setAvailableBoatIds(null); }, 0);
      return () => { isMounted = false; clearTimeout(timer); };
    }
    const loadAvailableBoats = async () => {
      const result = await consultarBarcosDisponibles({ fecha: date, claveFranja: timeSlot });
      if (!isMounted) return;
      if (!result.ok) {
        setAvailableBoatIds(null);
        return;
      }
      const ids = new Set(result.data.map((b) => b.barco_id));
      setAvailableBoatIds(ids);
      setSelectedBoat((prev) => (prev && !ids.has(prev) ? "" : prev));
    };
    loadAvailableBoats();
    return () => { isMounted = false; };
  }, [isModalOpen, date, timeSlot]);

  useEffect(() => {
    const calculatePrice = () => {
      if (!isModalOpen || !selectedBoat || !date || !timeSlot) {
        setPrice("");
        setAppliedRateInfo(null);
        return;
      }

      // «Repetir última reserva»: se conserva el precio base heredado.
      if (precioForzado !== null) {
        setPrice(precioForzado.toString());
        return;
      }

      const rate = findApplicableRate(rates, selectedBoat, date, timeSlot);
      if (rate) {
        const finalPrice = calculateFinalPrice(rate.price, Number(rate.discount_pct ?? 0));
        setPrice(finalPrice.toString());
        setAppliedRateInfo(`Tarifa ${rate.temporadas?.name} aplicada (Base: ${rate.price}€ - ${rate.discount_pct}% desc.)`);
      } else {
        setPrice("");
        setAppliedRateInfo("No hay tarifa configurada para este barco/fecha/horario.");
      }
    };

    const timer = setTimeout(calculatePrice, 0);
    return () => clearTimeout(timer);
  }, [isModalOpen, selectedBoat, date, timeSlot, rates, precioForzado]);

  // Última reserva del cliente seleccionado (botón «Repetir última reserva»).
  // El estado guardado solo vale para el cliente con el que se cargó: al cerrar
  // el modal o cambiar de cliente se ignora en el render (sin efecto/reset).
  const ultimaReservaVisible =
    isModalOpen && selectedClient && ultimaReserva?.clienteId === selectedClient
      ? ultimaReserva
      : null;

  useEffect(() => {
    let isMounted = true;

    if (!isModalOpen || !selectedClient) {
      return () => {
        isMounted = false;
      };
    }

    const cargarUltimaReserva = async () => {
      const { data } = await supabase
        .from("reservas")
        .select("id, barco_id, fecha, clave_franja, total_price, propuestas (base_price, total_price)")
        .eq("cliente_id", selectedClient)
        .order("fecha", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!isMounted || !data) {
        if (isMounted) setUltimaReserva(null);
        return;
      }

      const propuesta = data.propuestas as { base_price?: number; total_price?: number } | null;
      const total = Number(propuesta?.total_price ?? data.total_price ?? 0);
      const precioBase = Number(propuesta?.base_price ?? data.total_price ?? 0);

      setUltimaReserva({
        clienteId: selectedClient,
        reservaId: data.id,
        barcoId: data.barco_id,
        fecha: data.fecha,
        claveFranja: data.clave_franja,
        precioBase,
        margen: Math.max(Math.round((total - precioBase) * 100) / 100, 0),
      });
    };

    void cargarUltimaReserva();

    return () => {
      isMounted = false;
    };
  }, [isModalOpen, selectedClient, supabase]);

  // Comisión por defecto del acuerdo vigente para el barco seleccionado.
  useEffect(() => {
    let isMounted = true;
    if (!isModalOpen || !selectedBoat) {
      return () => {
        isMounted = false;
      };
    }

    const cargarComisionAcuerdo = async () => {
      const resultado = await consultarComisionAcuerdo({ barcoId: selectedBoat });
      if (!isMounted) return;
      setComisionAcuerdo({
        barcoId: selectedBoat,
        pctComision: resultado.ok && resultado.data ? resultado.data.pctComision : null,
      });
    };

    void cargarComisionAcuerdo();

    return () => {
      isMounted = false;
    };
  }, [isModalOpen, selectedBoat]);

  // Estado de firma del acuerdo con el armador del barco seleccionado (0047).
  useEffect(() => {
    let isMounted = true;
    if (!isModalOpen || !selectedBoat) {
      return () => {
        isMounted = false;
      };
    }

    const cargarAcuerdoBarco = async () => {
      const resultado = await consultarAcuerdoBarco({ barcoId: selectedBoat });
      if (!isMounted) return;
      setAcuerdoBarco({
        barcoId: selectedBoat,
        requiereFirma: resultado.ok ? resultado.data.requiereFirma : false,
        firmado: resultado.ok ? resultado.data.firmado : true,
      });
    };

    void cargarAcuerdoBarco();

    return () => {
      isMounted = false;
    };
  }, [isModalOpen, selectedBoat]);

  const repetirUltimaReserva = () => {
    if (!ultimaReservaVisible) return;

    setPrecioForzado(ultimaReservaVisible.precioBase);
    setPrice(String(ultimaReservaVisible.precioBase));
    setMargen(ultimaReservaVisible.margen > 0 ? String(ultimaReservaVisible.margen) : "");
    if (ultimaReservaVisible.barcoId) setSelectedBoat(ultimaReservaVisible.barcoId);
    setTimeSlot(ultimaReservaVisible.claveFranja);
    setAppliedRateInfo(
      `Última reserva del ${ultimaReservaVisible.fecha}: precio base y margen precargados. Elige la nueva fecha.`
    );
    toast.success("Última reserva precargada", {
      description: "Se ha copiado el barco, la franja, el precio base y el margen.",
    });
  };

  const openModal = () => {
    setSelectedClient(""); setSelectedBoat("");
    setDate(new Date().toISOString().split("T")[0]);
    setTimeSlot(""); setPrice(""); setBlockedSlots([]); setAppliedRateInfo(null);
    setMargen(""); setMoneda("EUR"); setPrecioForzado(null); setUltimaReserva(null);
    setComisionAcuerdo(null);
    setAcuerdoBarco(null);
    setIsModalOpen(true);
  };

  const handleAddProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!timeSlot || !price) { toast.warning("Selecciona un horario válido y espera a que se calcule el precio."); return; }
    setSaving(true);
    setError(null);
    
    const [availRes, propRes] = await Promise.all([
      supabase.from("disponibilidad").select("clave_franja").eq("barco_id", selectedBoat).eq("fecha", date),
      supabase.from("propuestas").select("clave_franja").eq("barco_id", selectedBoat).eq("fecha", date).neq("status", "rechazada")
    ]);
    const existingSlots = [...(availRes.data || []).map(a => a.clave_franja), ...(propRes.data || []).map(p => p.clave_franja)];
    const conflict = existingSlots.find(slot => isOverlapping(slot, timeSlot));
    
    if (conflict) {
      toast.error(`Conflicto de horario con ${conflict}`);
      setSaving(false);
      return;
    }

    // Alta con la agencia activa explícita (§6.4 #13): manda el selector.
    const creada = await crearPropuesta({
      clienteId: selectedClient,
      barcoId: selectedBoat,
      fecha: date,
      claveFranja: timeSlot,
      precio: Number(price),
      margenAgencia: Number(margen) || 0,
      moneda,
    });

    if (!creada.ok) {
      toast.error("Error al crear propuesta: " + creada.error);
      setSaving(false);
      return;
    }

    const propuestaId = creada.data.propuestaId;

    // El TBC se crea en BD (transaccional) y es la barrera real contra dobles reservas.
    const tbc = await crearTbc({ barcoId: selectedBoat, fecha: date, claveFranja: timeSlot });

    if (!tbc.ok) {
      const { error: deleteError } = await supabase.from("propuestas").delete().eq("id", propuestaId);
      if (deleteError) {
        toast.error(`La franja no se pudo bloquear (${tbc.error}) y la propuesta quedó creada: ${deleteError.message}`);
      } else {
        toast.error(`No se pudo bloquear la franja: ${tbc.error}. La propuesta no se ha creado.`);
      }
    } else {
      setIsModalOpen(false);
      toast.success("Propuesta creada", {
        description: `Franja en TBC hasta las ${formatHora(tbc.data.expiraEl)} (${tbc.data.minutosTbc} min).`
      });
    }

    await fetchData();
    setSaving(false);
  };

  const requestDeleteProposal = (id: string, clientName: string) => {
    setConfirmConfig({
      title: "Eliminar Propuesta",
      message: `¿Estás seguro de que quieres eliminar la propuesta de ${clientName}? Esta acción no se puede deshacer.`,
      action: async () => {
        const { error } = await supabase.from("propuestas").delete().eq("id", id);
        if (error) toast.error("Error al borrar: " + error.message);
        else { await fetchData(); toast.success("Propuesta eliminada"); }
      }
    });
    setConfirmOpen(true);
  };

  const handleReleaseTbc = async (p: Proposal) => {
    if (!p.barco_id) {
      toast.error("La propuesta no tiene barco asignado.");
      return;
    }
    const result = await liberarTbc({
      barcoId: p.barco_id,
      fecha: p.fecha,
      claveFranja: p.clave_franja,
    });
    if (!result.ok) {
      toast.error("No se pudo liberar el TBC: " + result.error);
      return;
    }
    if (result.data.liberado) toast.success("TBC liberado. La franja vuelve a estar disponible.");
    else toast.warning("Esa franja ya no estaba en TBC.");
    await fetchData();
  };

  const copyClientLink = (proposalId: string) => {
    const url = `${window.location.origin}/client/${proposalId}`;
    navigator.clipboard.writeText(url);
    toast.success("Enlace del portal copiado", { description: "Envíalo al cliente por WhatsApp o Email." });
  };

  // `undefined` = consultando, `null` = sin acuerdo configurado.
  const comisionAcuerdoVisible =
    selectedBoat && comisionAcuerdo?.barcoId === selectedBoat
      ? comisionAcuerdo.pctComision
      : undefined;

  const estimacionComision =
    typeof comisionAcuerdoVisible === "number" && Number(price) > 0
      ? Math.round(Number(price) * comisionAcuerdoVisible) / 100
      : null;

  // `true` solo cuando la agencia activa necesita firmar el acuerdo y aún falta.
  const acuerdoSinFirmar =
    !!selectedBoat &&
    acuerdoBarco?.barcoId === selectedBoat &&
    acuerdoBarco.requiereFirma &&
    !acuerdoBarco.firmado;

  // 0049: lista visible tras el filtro rápida Activas / Todas de la vista de
  // flota. En cuentas de agencia no hay filtro y se muestran todas las suyas.
  const modoFlota = accesoFlota?.modoFlota === true;
  const propuestasVisibles = useMemo(
    () =>
      modoFlota && filtroPropuestas === "activas"
        ? proposals.filter((p) => propuestaEstaActiva(p.status))
        : proposals,
    [modoFlota, filtroPropuestas, proposals]
  );

  return (
    <div className="space-y-6 relative">
      <PageHeaderNautico
        eyebrow="Comercial"
        titulo="Propuestas"
        subtitulo="Crea ofertas con el desglose real y conviértelas en reservas."
        icono={FileText}
        acciones={
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            {modoFlota && (
              <div
                data-seccion-tour="filtro-propuestas-flota"
                className="inline-flex items-center rounded-lg border border-white/10 bg-white/5 p-1"
                role="group"
              >
                <button
                  type="button"
                  onClick={() => setFiltroPropuestas("activas")}
                  aria-pressed={filtroPropuestas === "activas"}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    filtroPropuestas === "activas"
                      ? "bg-lux-turquoise/20 text-lux-sea"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {t("propuestas.filtro-activas")}
                </button>
                <button
                  type="button"
                  onClick={() => setFiltroPropuestas("todas")}
                  aria-pressed={filtroPropuestas === "todas"}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    filtroPropuestas === "todas"
                      ? "bg-lux-turquoise/20 text-lux-sea"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {t("propuestas.filtro-todas")}
                </button>
              </div>
            )}
            <PresentacionFlota />
            <button data-seccion-tour="nueva-propuesta" onClick={openModal} className="btn-lux w-full sm:w-auto">
              <Plus size={18} /> {t("propuestas.nueva")}
            </button>
          </div>
        }
      />

      {error && <div className="bg-red-500/10 border border-red-500 text-red-500 p-4 rounded-lg">Error: {error}</div>}

      <div data-seccion-tour="tabla-propuestas" className="surface lux-elevated min-w-0 overflow-x-clip rounded-2xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse align-middle">
            <thead>
              <tr className="bg-slate-50 text-slate-500 text-sm border-b border-slate-900/8">
                <th className="px-3 py-3 font-medium">{t("comun.cliente")}</th>
                <th className="px-3 py-3 font-medium">{t("tabla.barco")}</th>
                <th className="px-3 py-3 font-medium">{t("comun.fecha-hora")}</th>
                <th className="px-3 py-3 font-medium">{t("tabla.precio")}</th>
                <th className="px-3 py-3 font-medium">{t("tabla.agente")}</th>
                <th className="px-3 py-3 font-medium">{t("tabla.estado-estado")}</th>
                <th className="px-3 py-3 font-medium text-right">{t("comunes.acciones")}</th>
              </tr>
            </thead>
            {/* APLICAMOS LA ANIMACIÓN AL TBODY */}
            <motion.tbody 
              variants={container} 
              initial="hidden" 
              animate="show" 
              className="divide-y divide-white/5"
            >
              {loading ? (
                <tr><td colSpan={7} className="px-6 py-8 text-center text-slate-400">{t("comun.cargando")}</td></tr>
              ) : propuestasVisibles.length === 0 ? (
                <tr><td colSpan={7} className="px-6 py-8 text-center text-slate-400">
                  {modoFlota && filtroPropuestas === "activas"
                    ? t("comun.sin-propuestas-activas")
                    : t("comun.sin-propuestas")}
                </td></tr>
              ) : (
                <AnimatePresence>
                  {propuestasVisibles.map((p) => {
                    const unread = unreadCounts[p.id] || 0;
                    const tbc = tbcPorFranja[tbcKey(p.barco_id, p.fecha, p.clave_franja)];
                    return (
                      <motion.tr 
                        key={p.id} 
                        variants={item}
                        className={`transition-colors group ${unread > 0 ? 'bg-orange-500/5 hover:bg-orange-500/10' : 'hover:bg-white/5'}`}
                      >
                        <td data-label={t("comun.cliente")} className="px-3 py-3 font-medium text-white">
                          <div className="flex flex-wrap items-center gap-2">
                            {unread > 0 && (
                              <span className="relative flex h-3 w-3">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-3 w-3 bg-orange-500"></span>
                              </span>
                            )}
                            {p.clientes?.nombre} {p.clientes?.apellidos}
                            {modoFlota && (
                              <OrigenFlotaBadge
                                agenciaId={p.agencia_id}
                                empresasPropias={accesoFlota?.empresasPropias ?? []}
                                nombresEmpresas={nombresEmpresas}
                                tourId="origen-propuesta"
                              />
                            )}
                          </div>
                        </td>
                        <td data-label={t("tabla.barco")} className="px-3 py-3 text-slate-300">{p.barcos?.nombre}</td>
                        <td data-label={t("tabla.fecha")} className="px-3 py-3 text-slate-300">
                          {p.fecha} <br/><span className="text-xs text-slate-500">{p.clave_franja}</span>
                          {tbc && (
                            <span className="mt-1 flex items-center gap-1 text-[10px] font-bold text-orange-400">
                              <Clock size={10} /> TBC {tbc.expiresAt ? `hasta ${formatHora(tbc.expiresAt)}` : "activo"}
                            </span>
                          )}
                        </td>
                        <td data-label={t("tabla.precio")} className="px-3 py-3 text-slate-300 font-bold">{p.total_price} €</td>
                        <td data-label={t("tabla.agente")} className="px-3 py-3">
                          {/* 0061: agente / responsable de la propuesta. Vale igual
                              para las propuestas en TBC: es la misma fila. */}
                          <AgenteBadge
                            agente={resolverAgente({
                              agenciaPropuestaId: p.agencia_id,
                              empresasPropias: accesoFlota?.empresasPropias ?? [],
                              nombresEmpresas,
                            })}
                            tourId="agente-propuesta"
                          />
                        </td>
                        <td data-label={t("tabla.estado-estado")} className="px-3 py-3">
                          <span className={`badge-lux ${p.status === 'aceptada' ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-400" : "border-amber-500/20 bg-amber-500/10 text-amber-400"}`}>
                            {etiquetaEstadoPropuesta(p.status)}
                          </span>
                        </td>
                        <td data-label={t("comunes.acciones")} className="px-3 py-3 text-right flex items-center justify-end gap-2 opacity-80 group-hover:opacity-100 transition-opacity">
                          <button onClick={() => copyClientLink(p.id)} className="text-slate-400 hover:text-white bg-white/5 hover:bg-white/10 p-2 rounded-md transition-colors" title={t("propuestas.copiar-enlace")}>
                            <Link2 size={16} />
                          </button>
                          {puedeFichaVip && p.barco_id && (
                            <Link
                              data-seccion-tour="ficha-vip"
                              href={`/dashboard/boats/${p.barco_id}/ficha-vip`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-lux-champagne hover:text-lux-navy bg-lux-champagne/10 hover:bg-lux-champagne/25 p-2 rounded-md transition-colors"
                              title="Ficha PDF white-label (agente VIP)"
                            >
                              <FileText size={16} />
                            </Link>
                          )}
                          {puedeChatWhatsapp && (
                            <button
                              data-seccion-tour="chat-propuesta"
                              onClick={() => { setChatProposal({ id: p.id, name: p.clientes?.nombre || '' }); setIsChatOpen(true); }}
                              className={`relative text-white p-2 rounded-md transition-colors ${unread > 0 ? 'bg-orange-600 hover:bg-orange-500' : 'bg-white/5 hover:bg-white/10'}`}
                              title={t("propuestas.abrir-chat")}
                            >
                              <MessageSquare size={16} />
                              {unread > 0 && <span className="absolute -top-1.5 -right-1.5 bg-red-600 text-white text-[9px] font-bold rounded-full w-4 h-4 flex items-center justify-center border-2 border-[#0f172a]">{unread}</span>}
                            </button>
                          )}
                          {tbc && (
                            <button onClick={() => handleReleaseTbc(p)} className="text-orange-400 hover:text-orange-300 bg-orange-500/10 hover:bg-orange-500/20 p-2 rounded-md transition-colors" title={t("propuestas.liberar-tbc")}>
                              <Unlock size={16} />
                            </button>
                          )}
                          {p.status === 'borrador' && (
                            <button data-seccion-tour="enviar-cliente" onClick={() => copyClientLink(p.id)} className="text-white bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white text-sm font-medium px-3 py-2 rounded-md transition-all flex items-center gap-1" title="La reserva se crea sola cuando el cliente paga">
                              <Link2 size={16} /> {t("propuestas.enviar-cliente")}
                            </button>
                          )}
                          {/* 0049: el armador no elimina propuestas de agencias (RLS de tenant). */}
                          {!accesoFlota?.soloLectura && (
                            <button onClick={() => requestDeleteProposal(p.id, p.clientes?.nombre || "")} className="text-slate-500 hover:text-red-400 hover:bg-red-500/10 p-2 rounded-md transition-colors" title="Eliminar">
                              <Trash2 size={16} />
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

      {/* MODAL NUEVA PROPUESTA */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="surface lux-elevated w-full max-w-lg overflow-hidden rounded-2xl flex flex-col max-h-[90vh]">
            <div className="flex justify-between items-center p-6 border-b border-slate-900/8 shrink-0">
              <h2 className="text-xl font-bold text-white">{t("propuestas.nueva")}</h2>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-white transition-colors"><X size={20} /></button>
            </div>
            <form onSubmit={handleAddProposal} className="p-6 space-y-4 overflow-y-auto custom-scrollbar">
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">{t("comun.cliente")}</label>
                <select required value={selectedClient} onChange={(e) => setSelectedClient(e.target.value)} className="w-full bg-white/5 text-white px-4 py-2.5 rounded-lg border border-white/10 focus:outline-none focus:border-blue-500 transition-colors">
                  <option value="">{t("propuestas.selecciona-cliente")}</option>
                  {clients.map(c => <option key={c.id} value={c.id} className="bg-slate-800">{c.nombre} {c.apellidos}</option>)}
                </select>

                {ultimaReservaVisible ? (
                  <div data-seccion-tour="repetir-ultima" className="mt-2 rounded-xl border border-lux-champagne/40 bg-lux-champagne/10 p-3">
                    <p className="text-[11px] font-semibold text-slate-200">
                      {t("propuestas.ultima-reserva")} {ultimaReservaVisible.fecha} · {ultimaReservaVisible.claveFranja}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {t("propuestas.base")} {ultimaReservaVisible.precioBase.toLocaleString("es-ES")} € · {t("propuestas.margen")}{" "}
                      {ultimaReservaVisible.margen.toLocaleString("es-ES")} €
                    </p>
                    <button
                      type="button"
                      onClick={repetirUltimaReserva}
                      className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-gradient-to-r from-lux-champagne to-lux-sea px-3 py-1.5 text-[11px] font-bold text-white shadow-[var(--shadow-glow-sea)] transition-transform hover:-translate-y-0.5"
                    >
                      <Repeat size={12} /> {t("propuestas.repetir-ultima")}
                    </button>
                  </div>
                ) : null}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">{t("tabla.barco")}</label>
                  <select required value={selectedBoat} onChange={(e) => { setSelectedBoat(e.target.value); setPrecioForzado(null); }} className="w-full bg-white/5 text-white px-4 py-2.5 rounded-lg border border-white/10 focus:outline-none focus:border-blue-500 transition-colors">
                    <option value="">{t("propuestas.selecciona")}</option>
                    {boats.map(b => {
                      const ocupado = availableBoatIds !== null && !availableBoatIds.has(b.id);
                      return (
                        <option key={b.id} value={b.id} className="bg-slate-800" disabled={ocupado}>
                          {b.nombre}{ocupado ? ` ${t("propuestas.ocupado")}` : ""}
                        </option>
                      );
                    })}
                  </select>
                  {availableBoatIds !== null && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      {availableBoatIds.size} {t("propuestas.barcos-libres")} {timeSlot}.
                    </p>
                  )}
                  {boats.length > 0 && (
                    <div className="custom-scrollbar mt-2 flex gap-2 overflow-x-auto pb-1">
                      {boats.map((b) => {
                        const ocupado = availableBoatIds !== null && !availableBoatIds.has(b.id);
                        const activo = selectedBoat === b.id;
                        return (
                          <button
                            key={b.id}
                            type="button"
                            disabled={ocupado}
                            onClick={() => { setSelectedBoat(b.id); setPrecioForzado(null); }}
                            title={ocupado ? `${b.nombre} ${t("propuestas.ocupado")}` : b.nombre}
                            className={`relative h-14 w-20 shrink-0 overflow-hidden rounded-lg border-2 transition-all ${
                              activo
                                ? "border-lux-turquoise ring-2 ring-lux-turquoise/30"
                                : "border-white/15 hover:border-lux-champagne/60"
                            } ${ocupado ? "opacity-40" : ""}`}
                          >
                            {b.imagenes?.[0] ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={b.imagenes[0]}
                                alt={`Portada de ${b.nombre}`}
                                className="h-full w-full object-cover"
                                loading="lazy"
                              />
                            ) : (
                              <span className="flex h-full w-full items-center justify-center bg-white/5 text-slate-400">
                                <Ship size={16} />
                              </span>
                            )}
                            <span className="absolute inset-x-0 bottom-0 truncate bg-black/55 px-1 py-0.5 text-[9px] font-semibold text-white">
                              {b.nombre}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">{t("tabla.fecha")}</label>
                  <input type="date" required value={date} min={new Date().toISOString().split("T")[0]} onChange={(e) => { setDate(e.target.value); setPrecioForzado(null); }} className="w-full bg-white/5 text-white px-4 py-2.5 rounded-lg border border-white/10 focus:outline-none focus:border-blue-500 transition-colors" />
                </div>
              </div>
              {acuerdoSinFirmar && (
                <div
                  data-seccion-tour="acuerdo-sin-firmar-propuesta"
                  className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2.5 text-[11px] leading-relaxed text-amber-200"
                >
                  <p className="flex items-start gap-1.5">
                    <AlertTriangle size={13} className="mt-0.5 shrink-0 text-amber-300" />
                    <span>
                      <strong className="font-semibold text-amber-100">
                        {t("propuestas.acuerdo-sin-firmar-titulo")}
                      </strong>{" "}
                      {t("propuestas.acuerdo-sin-firmar-texto")}
                    </span>
                  </p>
                  <Link
                    href="/dashboard/acuerdos"
                    className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-100 underline decoration-amber-300/60 underline-offset-2 hover:text-white"
                  >
                    {t("propuestas.acuerdo-sin-firmar-cta")}
                  </Link>
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">{t("propuestas.horarios")}</label>
                {!selectedBoat ? (
                  <div className="text-sm text-slate-500 bg-white/5 p-4 rounded-lg text-center border border-white/10 border-dashed">
                    {t("propuestas.selecciona-barco-fecha")}
                  </div>
                ) : checkingAvailability ? (
                  <div className="text-sm text-slate-400 p-3 text-center">{t("propuestas.comprobando")}</div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {franjas.map(franja => {
                      const { horas, etiqueta } = formatearClaveFranja(franja.clave);
                      const isBlocked = blockedSlots.includes(franja.clave);
                      const isSelected = timeSlot === franja.clave;
                      return (
                        <button key={franja.id} type="button" disabled={isBlocked} onClick={() => { setTimeSlot(franja.clave); setPrecioForzado(null); }}
                          className={`px-2 py-2.5 text-xs font-medium rounded-lg border transition-all duration-200 text-center ${
                            isBlocked ? "bg-red-500/10 text-red-500/50 border-red-500/20 cursor-not-allowed line-through" 
                            : isSelected ? "bg-blue-600 text-white border-blue-500 shadow-[0_0_10px_rgba(37,99,235,0.3)]"
                            : "bg-white/5 text-slate-400 border-white/10 hover:border-slate-500"
                          }`}>
                          {horas}<br/>
                          <span className="opacity-75">{etiqueta ?? franja.puerto ?? t("calendario.franja")}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* MARGEN DE AGENCIA Y TOTAL AL CLIENTE (Bloque 2) */}
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">
                  {t("propuestas.margen-agencia")}
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={margen}
                  onChange={(e) => setMargen(e.target.value)}
                  placeholder="0"
                  className="w-full bg-white/5 text-white px-4 py-2.5 rounded-lg border border-white/10 focus:outline-none focus:border-blue-500 transition-colors"
                />
                <label
                  htmlFor="propuesta-moneda"
                  className="mt-3 block text-sm font-medium text-slate-300 mb-1"
                >
                  {t("propuestas.moneda")}
                </label>
                <select
                  id="propuesta-moneda"
                  value={moneda}
                  onChange={(e) => setMoneda(e.target.value as "EUR" | "USD" | "GBP")}
                  className="w-full bg-white/5 text-white px-4 py-2.5 rounded-lg border border-white/10 focus:outline-none focus:border-blue-500 transition-colors"
                >
                  <option value="EUR" className="bg-slate-900">EUR (€)</option>
                  <option value="USD" className="bg-slate-900">USD ($)</option>
                  <option value="GBP" className="bg-slate-900">GBP (£)</option>
                </select>
                <p className="mt-1 text-[11px] text-slate-400">
                  {t("propuestas.total-cliente")}{" "}
                  <span className="font-semibold text-white">
                    {(Number(price || 0) + Number(margen || 0)).toLocaleString("es-ES")}{" "}
                    {moneda === "USD" ? "$" : moneda === "GBP" ? "£" : "€"}
                  </span>{" "}
                  {t("propuestas.total-cliente-nota")}
                </p>

                {/* COMISIÓN DEL ACUERDO VIGENTE (vista previa interna del agente) */}
                <div
                  data-seccion-tour="comision-acuerdo-propuesta"
                  className="mt-2 rounded-xl border border-lux-sea/30 bg-lux-sea/10 px-3 py-2.5 text-[11px] leading-relaxed text-slate-300"
                >
                  <p className="flex items-start gap-1.5">
                    <Info size={12} className="mt-0.5 shrink-0 text-lux-turquoise" />
                    <span>
                      {!selectedBoat ? (
                        t("propuestas.comision-acuerdo-selecciona")
                      ) : comisionAcuerdoVisible === undefined ? (
                        t("propuestas.comision-acuerdo-cargando")
                      ) : comisionAcuerdoVisible === null ? (
                        t("propuestas.comision-acuerdo-sin")
                      ) : (
                        <>
                          {t("propuestas.comision-acuerdo")}{" "}
                          <strong className="font-semibold text-white">
                            {comisionAcuerdoVisible.toLocaleString("es-ES")} %
                          </strong>
                          {estimacionComision !== null ? (
                            <>
                              {" "}
                              (
                              <strong className="font-semibold text-white">
                                {estimacionComision.toLocaleString("es-ES", {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}{" "}
                                €
                              </strong>{" "}
                              {t("propuestas.comision-acuerdo-base")})
                            </>
                          ) : null}
                        </>
                      )}
                    </span>
                  </p>
                </div>
              </div>

              {/* CAMPO DE PRECIO AUTOMÁTICO */}
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">{t("propuestas.precio-base-barco")}</label>
                <div className="relative">
                  <input type="number" readOnly value={price} className="w-full bg-white/5 text-emerald-400 font-bold text-lg px-4 py-2.5 rounded-lg border border-white/10 cursor-not-allowed" placeholder={t("propuestas.esperando-calculo")} />
                  <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500">
                    <Lock size={16} />
                  </div>
                </div>
                {appliedRateInfo && (
                  <div className="flex items-center gap-1 mt-2 text-xs text-blue-400">
                    <Info size={12} /> {appliedRateInfo}
                  </div>
                )}
              </div>

              <div className="pt-4 flex flex-col sm:flex-row gap-3 shrink-0">
                <button type="button" onClick={() => setIsModalOpen(false)} className="btn-lux-ghost order-2 flex-1 sm:order-1">{t("boton.cancelar")}</button>
                <button type="submit" disabled={saving || !timeSlot || !price || acuerdoSinFirmar} className="btn-lux order-1 flex-1 sm:order-2">
                  {saving ? t("boton.guardar") + "..." : t("propuestas.crear")}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {chatProposal && (
        <ChatModal 
          isOpen={isChatOpen} 
          onClose={() => { setIsChatOpen(false); refrescarNoLeidos(); }} 
          proposalId={chatProposal.id} 
          clientName={chatProposal.name} 
          onRead={refrescarNoLeidos}
        />
      )}

      <ConfirmDialog 
        isOpen={confirmOpen} onClose={() => setConfirmOpen(false)} onConfirm={confirmConfig.action}
        title={confirmConfig.title} message={confirmConfig.message} confirmText="Sí, continuar" type="danger"
      />
    </div>
  );
}