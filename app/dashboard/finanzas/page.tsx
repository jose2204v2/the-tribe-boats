"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/utils/client";
import type { Database } from "@/utils/database.types";
import { toast } from "sonner";
import {
  Anchor,
  Banknote,
  CalendarDays,
  Check,
  CircleDollarSign,
  Coins,
  LoaderCircle,
  PiggyBank,
  Plus,
  Receipt,
  RefreshCw,
  Ship,
  Trash2,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { obtenerContextoSesion } from "@/app/actions/sesion";
import {
  cancelarPagoEmpleado,
  crearGastoEmpresa,
  crearPagoEmpleado,
  eliminarGastoEmpresa,
  eliminarPagoEmpleado,
  marcarPagoEmpleadoPagado,
} from "@/app/actions/finanzas";
import {
  CATEGORIAS_GASTO,
  TIPOS_PAGO_EMPLEADO,
  type CategoriaGasto,
  type TipoPagoEmpleado,
} from "@/utils/finanzas";
import { fechaHoyISO, formatearEuros } from "@/utils/operacion";
import {
  construirAniosDisponibles,
  esAnioArchivo,
  obtenerAniosDisponibles,
  rangoDeAnios,
} from "@/utils/anios-operativos";
import type { ContextoSesion } from "@/utils/sesion";
import { puedeVerFinanzas } from "@/utils/sesion";
import PageHeaderNautico from "../components/PageHeaderNautico";
import { StaggerGrid, StaggerItem, InteractiveCard } from "../components/MotionPrimitives";

/**
 * Finanzas corporativas del armador (THE TRIBE Bloque C, migracion `0037`).
 *
 * Solo Marc (empresa armadora activa con permiso financiero) y el admin de
 * plataforma: lo cierran la RLS (`es_miembro`), el guard de ruta
 * (`utils/sesion.ts`) y las Server Actions (`app/actions/finanzas.ts`).
 *
 * - Ingresos: `pagos` completados de lineas cuyo cobrador es la empresa
 *   activa o cuyo barco es suyo (via `lineas_reserva`/`reservas`), en el
 *   rango elegido.
 * - Comisiones devengadas/pagadas: `comisiones_ledger` del armador activo.
 * - Gastos y pagos a empleados: `gastos_empresa` y `pagos_empleados` propios,
 *   con formularios rapidos y acciones (marcar pagado, cancelar, eliminar).
 * - Rentabilidad: por barco (ingresos - gastos del barco - comisiones de su
 *   flota) y por agente pagador (Joel VIP vs. agentes simples), leyendo
 *   `empresas.nivel_agente`.
 */
// Columnas que la pantalla usa de verdad: nada de `select('*')`.
type Gasto = Pick<
  Database["public"]["Tables"]["gastos_empresa"]["Row"],
  "id" | "empresa_id" | "barco_id" | "categoria" | "concepto" | "importe" | "fecha" | "factura_url" | "notas"
>;
type PagoEmpleado = Pick<
  Database["public"]["Tables"]["pagos_empleados"]["Row"],
  "id" | "empresa_id" | "empleado_id" | "tipo" | "concepto" | "importe" | "fecha_pago" | "estado" | "metodo_pago" | "periodo_desde" | "periodo_hasta"
>;
type LedgerRow = Database["public"]["Functions"]["comisiones_ledger"]["Returns"][number];

type BarcoOpcion = { id: string; nombre: string };
type TrabajadorOpcion = { id: string; nombre: string; puesto: string | null };
type EmpresaOpcion = { id: string; nombre: string; nivel_agente: string };

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

function primerDiaMes(fechaISO: string): string {
  return `${fechaISO.slice(0, 7)}-01`;
}
function ultimoDiaMes(fechaISO: string): string {
  const [anio, mes] = fechaISO.split("-").map(Number);
  const ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  return `${fechaISO.slice(0, 7)}-${String(ultimo).padStart(2, "0")}`;
}
function fechaLegible(fecha: string | null): string {
  if (!fecha) return "—";
  const [anio, mes, dia] = fecha.split("-");
  if (!anio || !mes || !dia) return fecha;
  return `${dia}/${mes}/${anio}`;
}
function etiquetaMes(clave: string): string {
  const [anio, mes] = clave.split("-");
  const indice = Number(mes) - 1;
  if (!anio || indice < 0 || indice > 11) return clave;
  return `${MESES[indice]} ${anio}`;
}
const redondear = (n: number) => Math.round(n * 100) / 100;

export default function FinanzasPage() {
  const supabase = useMemo(() => createClient(), []);

  const [contexto, setContexto] = useState<ContextoSesion | null>(null);
  const [autorizado, setAutorizado] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [procesando, setProcesando] = useState<string | null>(null);

  const [gastos, setGastos] = useState<Gasto[]>([]);
  const [pagosEmpleados, setPagosEmpleados] = useState<PagoEmpleado[]>([]);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [ingresosPorBarco, setIngresosPorBarco] = useState<Map<string, number>>(new Map());
  const [barcos, setBarcos] = useState<BarcoOpcion[]>([]);
  const [trabajadores, setTrabajadores] = useState<TrabajadorOpcion[]>([]);
  const [empresasAgentes, setEmpresasAgentes] = useState<EmpresaOpcion[]>([]);

  // Filtros: mes actual por defecto (rango editable) + barco opcional.
  const [desde, setDesde] = useState(() => primerDiaMes(fechaHoyISO()));
  const [hasta, setHasta] = useState(() => ultimoDiaMes(fechaHoyISO()));
  const [mesClave, setMesClave] = useState(() => fechaHoyISO().slice(0, 7));
  // 0053: selector de año e «Incluir históricas».
  // 0059: los años ya no se escriben a mano: salen de BD + año actual + el
  // siguiente (helper `utils/anios-operativos.ts`), así 2028, 2029… aparecen
  // soles.
  const [anioFiltro, setAnioFiltro] = useState(() => fechaHoyISO().slice(0, 4));
  const [aniosOperativos, setAniosOperativos] = useState<number[]>(
    () => construirAniosDisponibles([]).operativos
  );
  const [incluirHistoricas, setIncluirHistoricas] = useState(false);
  const [barcoFiltro, setBarcoFiltro] = useState("");

  const empresaActivaId = contexto?.empresaActivaId ?? null;

  const aplicarMes = (clave: string) => {
    setMesClave(clave);
    setAnioFiltro(clave ? clave.slice(0, 4) : "");
    if (!clave) return;
    const base = `${clave}-15`;
    setDesde(primerDiaMes(base));
    setHasta(ultimoDiaMes(base));
  };

  // 0053: el selector de año fija el rango completo del ejercicio; «Todos»
  // cubre del primer al último año disponible (histórico + temporada en curso).
  const aplicarAnio = (valor: string) => {
    setAnioFiltro(valor);
    setMesClave("");
    if (valor === "") return;
    if (valor === "todos") {
      const { desde: inicio, hasta: fin } = rangoDeAnios(aniosOperativos);
      setDesde(inicio);
      setHasta(fin);
      return;
    }
    setDesde(`${valor}-01-01`);
    setHasta(`${valor}-12-31`);
  };

  const cargar = useCallback(async () => {
    setError(null);
    try {
      const contextoActual = await obtenerContextoSesion();
      setContexto(contextoActual);
      const puede = contextoActual ? puedeVerFinanzas(contextoActual) : false;
      setAutorizado(puede);
      const empresaId = contextoActual?.empresaActivaId ?? null;
      if (!puede || !empresaId) return;

      const [barcosRes, membresiasRes, empresasRes, ledgerRes, aniosBd] = await Promise.all([
        supabase
          .from("barcos")
          .select("id, nombre")
          .eq("empresa_id", empresaId)
          .eq("es_historico", false)
          .order("nombre"),
        supabase.from("membresias").select("usuario_id, puesto, activo").eq("empresa_id", empresaId),
        supabase.from("empresas").select("id, nombre, nivel_agente"),
        supabase.rpc("comisiones_ledger"),
        // 0059: años del selector (BD + año actual + siguiente), sin hardcodear.
        obtenerAniosDisponibles(supabase),
      ]);

      const opcionesBarco = (barcosRes.data ?? []) as BarcoOpcion[];
      setBarcos(opcionesBarco);
      setEmpresasAgentes((empresasRes.data ?? []) as EmpresaOpcion[]);
      setLedger((ledgerRes.data ?? []) as LedgerRow[]);
      setAniosOperativos(aniosBd.operativos);

      const membresias = membresiasRes.data ?? [];
      const usuarioIds = membresias.map((m) => m.usuario_id);

      const [gastosRes, pagosRes, pagosCobroRes, historicasRes, usuariosRes] = await Promise.all([
        supabase
          .from("gastos_empresa")
          .select("id, empresa_id, barco_id, categoria, concepto, importe, fecha, factura_url, notas")
          .eq("empresa_id", empresaId)
          .order("fecha", { ascending: false }),
        supabase
          .from("pagos_empleados")
          .select("id, empresa_id, empleado_id, tipo, concepto, importe, fecha_pago, estado, metodo_pago, periodo_desde, periodo_hasta")
          .eq("empresa_id", empresaId)
          .order("fecha_pago", { ascending: false }),
        supabase.from("pagos").select("amount, status, created_at, linea_id, empresa_cobradora_id").eq("status", "completado").gte("created_at", `${desde}T00:00:00`).lte("created_at", `${hasta}T23:59:59`),
        // 0053: históricas (importador 2023-2026) solo cuando se pide: no tienen
        // `pagos` asociados y su ingreso es `reservas.total_price` por su fecha.
        incluirHistoricas
          ? supabase.from("reservas").select("barco_id, total_price").eq("es_historica", true).gte("fecha", desde).lte("fecha", hasta)
          : Promise.resolve({ data: [], error: null }),
        usuarioIds.length > 0
          ? supabase.from("usuarios").select("id, first_name, last_name, email").in("id", usuarioIds)
          : Promise.resolve({
              data: [] as { id: string; first_name: string | null; last_name: string | null; email: string | null }[],
              error: null,
            }),
      ]);

      const usuariosPorId = new Map((usuariosRes.data ?? []).map((u) => [u.id, u]));
      const opcionesTrabajador: TrabajadorOpcion[] = membresias.map((m) => {
        const u = usuariosPorId.get(m.usuario_id);
        return {
          id: m.usuario_id,
          nombre: [u?.first_name, u?.last_name].filter(Boolean).join(" ") || u?.email || "Trabajador",
          puesto: m.puesto,
        };
      });
      setTrabajadores(opcionesTrabajador);

      // Ningún fallo de consulta puede quedar silencioso: si algo falla se
      // muestra el mensaje real en pantalla en vez de quedarse «Cargando…».
      const errores = [gastosRes.error, pagosRes.error, pagosCobroRes.error, historicasRes.error, usuariosRes.error]
        .map((fallo) => fallo?.message)
        .filter((mensaje): mensaje is string => Boolean(mensaje));
      if (errores.length > 0) setError([...new Set(errores)].join(" · "));

      setGastos((gastosRes.data ?? []) as Gasto[]);
      setPagosEmpleados((pagosRes.data ?? []) as PagoEmpleado[]);

      // Ingresos por barco: pagos completados de lineas de reservas de la flota
      // (o cobrados directamente por la empresa activa).
      const porBarco = new Map<string, number>();
      const lineaIds = [...new Set((pagosCobroRes.data ?? []).map((p) => p.linea_id).filter(Boolean))] as string[];
      const barcoDeLinea = new Map<string, string | null>();
      if (lineaIds.length > 0) {
        const { data: lineas } = await supabase.from("lineas_reserva").select("id, reserva_id").in("id", lineaIds);
        const reservaIds = [...new Set((lineas ?? []).map((l) => l.reserva_id))];
        const barcoDeReserva = new Map<string, string | null>();
        if (reservaIds.length > 0) {
          const { data: reservas } = await supabase.from("reservas").select("id, barco_id").in("id", reservaIds);
          for (const r of reservas ?? []) barcoDeReserva.set(r.id, r.barco_id);
        }
        for (const l of lineas ?? []) barcoDeLinea.set(l.id, barcoDeReserva.get(l.reserva_id) ?? null);
      }
      for (const pago of pagosCobroRes.data ?? []) {
        const barcoId = pago.linea_id ? barcoDeLinea.get(pago.linea_id) ?? null : null;
        const esDeFlota = barcoId ? opcionesBarco.some((b) => b.id === barcoId) : false;
        const cobradoPorMi = pago.empresa_cobradora_id === empresaId;
        if (!esDeFlota && !cobradoPorMi) continue;
        const claveBarco = barcoId ?? "sin-barco";
        porBarco.set(claveBarco, (porBarco.get(claveBarco) ?? 0) + Number(pago.amount ?? 0));
      }
      if (incluirHistoricas) {
        const historicas = (historicasRes.data ?? []) as {
          barco_id: string | null;
          total_price: number | null;
        }[];
        for (const historica of historicas) {
          if (!historica.barco_id) continue;
          if (!opcionesBarco.some((b) => b.id === historica.barco_id)) continue;
          porBarco.set(
            historica.barco_id,
            (porBarco.get(historica.barco_id) ?? 0) + Number(historica.total_price ?? 0)
          );
        }
      }
      setIngresosPorBarco(porBarco);
    } catch (fallo) {
      // Antes un throw dejaba `cargando` en true para siempre (pantalla
      // bloqueada en «Cargando finanzas…»). Ahora siempre se sale del spinner.
      console.error("[finanzas]", fallo);
      setError(
        fallo instanceof Error && fallo.message
          ? fallo.message
          : "No se pudieron cargar las finanzas. Inténtalo de nuevo."
      );
    } finally {
      setCargando(false);
    }
  }, [supabase, desde, hasta, incluirHistoricas]);

  useEffect(() => {
    const cargarInicial = async () => {
      await cargar();
    };
    void cargarInicial();
  }, [cargar]);

  /* -----------------------------------------------------------------------
   * Derivados: filtrados por rango (y barco) + KPIs + rentabilidad
   * --------------------------------------------------------------------- */
  const enRango = (fecha: string) => fecha >= desde && fecha <= hasta;

  const gastosFiltrados = useMemo(
    () => gastos.filter((g) => enRango(g.fecha) && (!barcoFiltro || g.barco_id === barcoFiltro)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [gastos, desde, hasta, barcoFiltro]
  );
  const pagosFiltrados = useMemo(
    () => pagosEmpleados.filter((p) => enRango(p.fecha_pago)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pagosEmpleados, desde, hasta]
  );

  const ledgerArmador = useMemo(
    () => (empresaActivaId ? ledger.filter((f) => f.owner_id === empresaActivaId && f.estado !== "anulada") : []),
    [ledger, empresaActivaId]
  );
  const comisionesEnRango = useMemo(
    () =>
      ledgerArmador.filter((f) => {
        const fecha = f.fecha_charter ?? "";
        return !fecha || enRango(fecha);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ledgerArmador, desde, hasta]
  );

  const ingresosBrutos = useMemo(
    () =>
      [...ingresosPorBarco.entries()]
        .filter(([barcoId]) => !barcoFiltro || barcoId === barcoFiltro)
        .reduce((total, [, importe]) => total + importe, 0),
    [ingresosPorBarco, barcoFiltro]
  );
  const comisionesDevengadas = comisionesEnRango.reduce((t, f) => t + Number(f.commission_amount ?? 0), 0);
  const comisionesPagadas = ledgerArmador
    .filter((f) => f.estado === "pagada" || f.estado === "confirmada")
    .reduce((t, f) => t + Number(f.commission_amount ?? 0), 0);
  const gastosTotales = gastosFiltrados.reduce((t, g) => t + Number(g.importe ?? 0), 0);
  const pagosEmpleadosPagados = pagosFiltrados
    .filter((p) => p.estado === "pagado")
    .reduce((t, p) => t + Number(p.importe ?? 0), 0);
  const pagosEmpleadosPendientes = pagosFiltrados
    .filter((p) => p.estado === "pendiente")
    .reduce((t, p) => t + Number(p.importe ?? 0), 0);
  const beneficioNeto = redondear(ingresosBrutos - comisionesDevengadas - gastosTotales - pagosEmpleadosPagados);

  const gastosPorCategoria = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const g of gastosFiltrados) mapa.set(g.categoria, (mapa.get(g.categoria) ?? 0) + Number(g.importe ?? 0));
    return [...mapa.entries()].sort((a, b) => b[1] - a[1]);
  }, [gastosFiltrados]);

  const rentabilidadBarco = useMemo(
    () =>
      barcos.map((barco) => {
        const ingresos = ingresosPorBarco.get(barco.id) ?? 0;
        const gastosBarco = gastos
          .filter((g) => g.barco_id === barco.id && enRango(g.fecha))
          .reduce((t, g) => t + Number(g.importe ?? 0), 0);
        const comisionesBarco = comisionesEnRango
          .filter((f) => f.barco_nombre === barco.nombre)
          .reduce((t, f) => t + Number(f.commission_amount ?? 0), 0);
        return { barco, ingresos, gastos: gastosBarco, comisiones: comisionesBarco, neto: redondear(ingresos - gastosBarco - comisionesBarco) };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [barcos, ingresosPorBarco, gastos, comisionesEnRango, desde, hasta]
  );

  const rentabilidadAgente = useMemo(() => {
    const nivelDe = new Map(empresasAgentes.map((e) => [e.id, e.nivel_agente]));
    const nombreDe = new Map(empresasAgentes.map((e) => [e.id, e.nombre]));
    const grupos = new Map<string, { etiqueta: string; devengadas: number; pagadas: number; comisiones: number }>();
    for (const fila of comisionesEnRango) {
      const agenciaId = fila.agency_id ?? "sin-agencia";
      const nivel = nivelDe.get(agenciaId) === "vip" ? "VIP (Joel)" : "Simple";
      const etiqueta = agenciaId === "sin-agencia" ? "Sin agencia" : `${nombreDe.get(agenciaId) ?? "Agencia"} · ${nivel}`;
      const actual = grupos.get(etiqueta) ?? { etiqueta, devengadas: 0, pagadas: 0, comisiones: 0 };
      actual.devengadas += Number(fila.commission_amount ?? 0);
      actual.comisiones += 1;
      if (fila.estado === "pagada" || fila.estado === "confirmada") actual.pagadas += Number(fila.commission_amount ?? 0);
      grupos.set(etiqueta, actual);
    }
    return [...grupos.values()].sort((a, b) => b.devengadas - a.devengadas);
  }, [comisionesEnRango, empresasAgentes]);

  const nombreBarco = (barcoId: string | null) => barcos.find((b) => b.id === barcoId)?.nombre ?? "General";
  const nombreTrabajador = (usuarioId: string) => trabajadores.find((t) => t.id === usuarioId)?.nombre ?? "Trabajador";

  /* -----------------------------------------------------------------------
   * Formularios rapidos + acciones de listado
   * --------------------------------------------------------------------- */
  const [gastoCategoria, setGastoCategoria] = useState<CategoriaGasto>("combustible");
  const [gastoConcepto, setGastoConcepto] = useState("");
  const [gastoImporte, setGastoImporte] = useState("");
  const [gastoFecha, setGastoFecha] = useState(() => fechaHoyISO());
  const [gastoBarco, setGastoBarco] = useState("");
  const [gastoFactura, setGastoFactura] = useState("");
  const [gastoNotas, setGastoNotas] = useState("");

  const [pagoEmpleado, setPagoEmpleado] = useState("");
  const [pagoTipo, setPagoTipo] = useState<TipoPagoEmpleado>("nómina");
  const [pagoConcepto, setPagoConcepto] = useState("");
  const [pagoImporte, setPagoImporte] = useState("");
  const [pagoFecha, setPagoFecha] = useState(() => fechaHoyISO());
  const [pagoDesde, setPagoDesde] = useState("");
  const [pagoHasta, setPagoHasta] = useState("");
  const [pagoMetodo, setPagoMetodo] = useState("");
  const [pagoReferencia, setPagoReferencia] = useState("");

  const handleGasto = async (evento: React.FormEvent) => {
    evento.preventDefault();
    const importe = Number(gastoImporte.replace(",", "."));
    if (!Number.isFinite(importe) || importe <= 0) {
      toast.error("Indica un importe de gasto valido.");
      return;
    }
    setProcesando("gasto");
    const resultado = await crearGastoEmpresa({
      categoria: gastoCategoria,
      concepto: gastoConcepto.trim(),
      importe,
      fecha: gastoFecha,
      barcoId: gastoBarco ? gastoBarco : null,
      facturaUrl: gastoFactura.trim() ? gastoFactura.trim() : undefined,
      notas: gastoNotas.trim() ? gastoNotas.trim() : undefined,
    });
    setProcesando(null);
    if (!resultado.ok) {
      toast.error(resultado.error);
      return;
    }
    toast.success("Gasto registrado.");
    setGastoConcepto("");
    setGastoImporte("");
    setGastoFactura("");
    setGastoNotas("");
    await cargar();
  };

  const handlePago = async (evento: React.FormEvent) => {
    evento.preventDefault();
    const importe = Number(pagoImporte.replace(",", "."));
    if (!pagoEmpleado) {
      toast.error("Elige al trabajador.");
      return;
    }
    if (!Number.isFinite(importe) || importe <= 0) {
      toast.error("Indica un importe valido.");
      return;
    }
    setProcesando("pago");
    const resultado = await crearPagoEmpleado({
      empleadoId: pagoEmpleado,
      tipo: pagoTipo,
      concepto: pagoConcepto.trim(),
      importe,
      fechaPago: pagoFecha,
      periodoDesde: pagoDesde || null,
      periodoHasta: pagoHasta || null,
      metodoPago: pagoMetodo.trim() ? pagoMetodo.trim() : undefined,
      referenciaExterna: pagoReferencia.trim() ? pagoReferencia.trim() : undefined,
    });
    setProcesando(null);
    if (!resultado.ok) {
      toast.error(resultado.error);
      return;
    }
    toast.success("Pago registrado como pendiente.");
    setPagoConcepto("");
    setPagoImporte("");
    setPagoReferencia("");
    await cargar();
  };

  const accionPago = async (pago: PagoEmpleado, accion: "pagado" | "cancelar" | "eliminar") => {
    if (accion === "eliminar" && !window.confirm("¿Eliminar este pago a empleado?")) return;
    setProcesando(pago.id);
    const resultado =
      accion === "pagado"
        ? await marcarPagoEmpleadoPagado({ pagoId: pago.id })
        : accion === "cancelar"
          ? await cancelarPagoEmpleado({ pagoId: pago.id })
          : await eliminarPagoEmpleado({ pagoId: pago.id });
    setProcesando(null);
    if (!resultado.ok) {
      toast.error(resultado.error);
      return;
    }
    toast.success(accion === "pagado" ? "Pago marcado como pagado." : accion === "cancelar" ? "Pago cancelado." : "Pago eliminado.");
    await cargar();
  };

  const accionGasto = async (gasto: Gasto) => {
    if (!window.confirm("¿Eliminar este gasto?")) return;
    setProcesando(gasto.id);
    const resultado = await eliminarGastoEmpresa({ gastoId: gasto.id });
    setProcesando(null);
    if (!resultado.ok) {
      toast.error(resultado.error);
      return;
    }
    toast.success("Gasto eliminado.");
    await cargar();
  };

  const claseInput = "min-h-10 rounded-lg border border-slate-900/12 bg-white px-3 py-2 text-sm text-lux-ink outline-none focus:border-lux-sea";

  // 0053: etiqueta corta del periodo activo (mes → año → todos → personalizado).
  const etiquetaPeriodo = mesClave
    ? etiquetaMes(mesClave)
    : anioFiltro === "todos"
      ? "todos los años"
      : anioFiltro
        ? `año ${anioFiltro}`
        : "periodo";

  // 0059: año de archivo histórico = ejercicio cerrado anterior al año actual.
  // En esos años no hay contabilidad de gastos/nóminas/comisiones cargada, así
  // que solo se pintan las tarjetas con registros reales (nada de 0,00 €); en
  // el año operativo en curso y en los futuros se mantienen todas.
  const esArchivoHistorico = esAnioArchivo(anioFiltro);
  const hayContabilidadCargada =
    gastosFiltrados.length > 0 || pagosFiltrados.length > 0 || comisionesEnRango.length > 0;

  const kpisPeriodo = [
    { clave: "ingresos", etiqueta: "Ingresos brutos cobrados", valor: ingresosBrutos, detalle: `${etiquetaPeriodo}${incluirHistoricas ? " · con históricas" : ""} · pagos completados`, icono: TrendingUp, tono: "text-emerald-600", visible: true },
    { clave: "comisiones-devengadas", etiqueta: "Comisiones devengadas", valor: comisionesDevengadas, detalle: `${comisionesEnRango.length} comisiones del periodo`, icono: CircleDollarSign, tono: "text-amber-600", visible: !esArchivoHistorico || comisionesEnRango.length > 0 },
    { clave: "comisiones-pagadas", etiqueta: "Comisiones pagadas (historico)", valor: comisionesPagadas, detalle: "confirmadas por la agencia", icono: Check, tono: "text-blue-600", visible: !esArchivoHistorico || comisionesPagadas > 0 },
    { clave: "gastos", etiqueta: "Gastos operativos", valor: gastosTotales, detalle: `${gastosFiltrados.length} gastos del periodo`, icono: Receipt, tono: "text-rose-600", visible: !esArchivoHistorico || gastosFiltrados.length > 0 },
    { clave: "pagos-empleados", etiqueta: "Pagos a empleados pagados", valor: pagosEmpleadosPagados, detalle: `${formatearEuros(pagosEmpleadosPendientes)} pendientes`, icono: Users, tono: "text-lux-sea", visible: !esArchivoHistorico || pagosFiltrados.length > 0 },
    { clave: "beneficio", etiqueta: "Beneficio neto del periodo", valor: beneficioNeto, detalle: "ingresos - comisiones - gastos - pagos", icono: PiggyBank, tono: beneficioNeto >= 0 ? "text-emerald-600" : "text-rose-600", visible: !esArchivoHistorico || hayContabilidadCargada || ingresosBrutos !== 0 },
  ];
  const kpis = kpisPeriodo.filter((kpi) => kpi.visible);

  // Aviso de error recuperable: siempre con botón para reintentar la carga.
  const avisoError = error ? (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-red-700"
    >
      <span>Error: {error}</span>
      <button
        type="button"
        data-seccion-tour="reintentar-finanzas"
        onClick={() => {
          setCargando(true);
          void cargar();
        }}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-red-500/40 bg-white px-3 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50"
      >
        <RefreshCw size={14} /> Reintentar
      </button>
    </div>
  ) : null;

  if (cargando) {
    return (
      <div className="surface rounded-2xl p-8 text-center text-slate-500">
        <LoaderCircle className="mx-auto mb-2 animate-spin" size={22} /> Cargando finanzas…
      </div>
    );
  }

  if (!autorizado) {
    return (
      <div className="space-y-4">
        {avisoError}
        {!error && (
          <div className="surface rounded-2xl p-8 text-center text-slate-500">
            {contexto === null
              ? "No hemos podido recuperar tu sesión. Recarga la página o vuelve a iniciar sesión."
              : "Finanzas es exclusiva del armador (Marc) y del administrador de plataforma. Tu puesto o tu tipo de empresa no tienen acceso a esta pantalla."}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeaderNautico
        eyebrow="THE TRIBE · Bloque C"
        titulo="Finanzas de empresa"
        subtitulo={`Contabilidad del armador ${contexto?.empresaActiva?.empresaNombre ?? ""}: ingresos cobrados, comisiones, gastos por categoría y barco, pagos a empleados y beneficio neto. Solo visible para Marc y el administrador.`}
        icono={Wallet}
        pills={[
          { texto: "Armador · cuentas propias", tono: "oro" },
          ...(contexto?.empresaActiva ? [{ texto: contexto.empresaActiva.empresaNombre, tono: "cristal" as const }] : []),
        ]}
      />

      {avisoError}

      <section data-seccion-tour="filtros-finanzas" className="card-luxury rounded-2xl p-4 md:p-5">
        <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
          <CalendarDays size={13} className="text-lux-sea" /> Periodo y barco
        </p>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-5">
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Año</span>
            <select
              value={anioFiltro}
              onChange={(e) => aplicarAnio(e.target.value)}
              className={`${claseInput} w-full`}
            >
              <option value="todos">
                Todos ({aniosOperativos[0]}–{aniosOperativos[aniosOperativos.length - 1]})
              </option>
              {[...aniosOperativos].reverse().map((anio) => (
                <option key={anio} value={String(anio)}>{anio}</option>
              ))}
              <option value="">Personalizado</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Mes</span>
            <input type="month" value={mesClave} onChange={(e) => aplicarMes(e.target.value)} className={`${claseInput} w-full`} />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Desde</span>
            <input
              type="date"
              value={desde}
              onChange={(e) => { setAnioFiltro(""); setDesde(e.target.value); }}
              className={`${claseInput} w-full`}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Hasta</span>
            <input
              type="date"
              value={hasta}
              onChange={(e) => { setAnioFiltro(""); setHasta(e.target.value); }}
              className={`${claseInput} w-full`}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Barco</span>
            <select value={barcoFiltro} onChange={(e) => setBarcoFiltro(e.target.value)} className={`${claseInput} w-full`}>
              <option value="">Toda la flota</option>
              {barcos.map((b) => (
                <option key={b.id} value={b.id}>{b.nombre}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-slate-600">
          <input
            type="checkbox"
            checked={incluirHistoricas}
            onChange={(e) => setIncluirHistoricas(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 accent-lux-sea"
          />
          <span>
            <span className="font-semibold text-lux-ink">Incluir históricas</span> · suma las reservas
            importadas 2023–2026 (su total por fecha de servicio) a ingresos y rentabilidad.
          </span>
        </label>
        <p className="mt-2 text-[11px] text-slate-500">
          Periodo activo: {fechaLegible(desde)} → {fechaLegible(hasta)}
          {mesClave ? ` · ${etiquetaMes(`${mesClave}-01`)}` : ""}
          {incluirHistoricas ? " · con históricas" : ""}
        </p>
      </section>

      <section data-seccion-tour="resumen-finanzas" className="space-y-2">
        <p className="text-xs font-semibold text-slate-500">
          Resumen del periodo
          {esArchivoHistorico
            ? " · Archivo histórico · sin contabilidad de gastos/nóminas cargada para este año"
            : ""}
        </p>
        <StaggerGrid className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {kpis.map((kpi) => (
            <StaggerItem key={kpi.clave} className="h-full">
              <InteractiveCard className="card-luxury flex h-full flex-col rounded-2xl p-5">
                <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                  <kpi.icono size={13} className={kpi.tono} /> {kpi.etiqueta}
                </p>
                <p className={`mt-1 text-2xl font-bold ${kpi.tono}`}>{formatearEuros(kpi.valor)}</p>
                <p className="mt-1 text-xs text-slate-500">{kpi.detalle}</p>
              </InteractiveCard>
            </StaggerItem>
          ))}
        </StaggerGrid>
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <section data-seccion-tour="rentabilidad-barco" className="card-luxury rounded-2xl p-4 md:p-5">
          <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
            <Ship size={13} className="text-lux-sea" /> Rentabilidad por barco
          </p>
          {rentabilidadBarco.length === 0 ? (
            <p className="mt-3 text-sm text-slate-400">Sin barcos en la empresa activa.</p>
          ) : (
            <div className="mt-3 space-y-3">
              {rentabilidadBarco.map(({ barco, ingresos, gastos, comisiones, neto }) => (
                <div key={barco.id} className="rounded-xl border border-slate-900/10 bg-white p-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="flex items-center gap-1.5 font-bold text-lux-ink">
                      <Anchor size={13} className="text-lux-sea" /> {barco.nombre}
                    </p>
                    <p className={`font-bold ${neto >= 0 ? "text-emerald-600" : "text-rose-600"}`}>{formatearEuros(neto)}</p>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Ingresos {formatearEuros(ingresos)} · Gastos {formatearEuros(gastos)} · Comisiones {formatearEuros(comisiones)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section data-seccion-tour="rentabilidad-agente" className="card-luxury rounded-2xl p-4 md:p-5">
          <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
            <TrendingUp size={13} className="text-lux-sea" /> Rentabilidad por agente pagador
          </p>
          {rentabilidadAgente.length === 0 ? (
            <p className="mt-3 text-sm text-slate-400">Sin comisiones en el periodo para esta empresa.</p>
          ) : (
            <div className="mt-3 space-y-3">
              {rentabilidadAgente.map((grupo) => (
                <div key={grupo.etiqueta} className="rounded-xl border border-slate-900/10 bg-white p-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-bold text-lux-ink">{grupo.etiqueta}</p>
                    <p className="font-bold text-amber-600">{formatearEuros(grupo.devengadas)}</p>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {grupo.comisiones} comisiones · ya pagadas {formatearEuros(grupo.pagadas)} · pendientes {formatearEuros(grupo.devengadas - grupo.pagadas)}
                  </p>
                </div>
              ))}
            </div>
          )}
          <p className="mt-3 text-[11px] text-slate-500">
            El nivel (VIP / simple) sale de <code className="rounded bg-slate-100 px-1">empresas.nivel_agente</code>: Joel es VIP y los demás agentes son simples.
          </p>
        </section>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <section data-seccion-tour="formulario-gasto" className="card-luxury rounded-2xl p-4 md:p-5">
          <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
            <TrendingDown size={13} className="text-rose-600" /> Registrar gasto
          </p>
          <form onSubmit={handleGasto} className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Categoría</span>
              <select value={gastoCategoria} onChange={(e) => setGastoCategoria(e.target.value as CategoriaGasto)} className={`${claseInput} w-full`}>
                {CATEGORIAS_GASTO.map((categoria) => (
                  <option key={categoria} value={categoria}>{categoria}</option>
                ))}
              </select>
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Concepto</span>
              <input value={gastoConcepto} onChange={(e) => setGastoConcepto(e.target.value)} required placeholder="Ej. Gasoil puerto Ibiza" className={`${claseInput} w-full`} />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Importe (€)</span>
              <input value={gastoImporte} onChange={(e) => setGastoImporte(e.target.value)} required inputMode="decimal" placeholder="120,00" className={`${claseInput} w-full`} />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Fecha</span>
              <input type="date" value={gastoFecha} onChange={(e) => setGastoFecha(e.target.value)} required className={`${claseInput} w-full`} />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Barco (opcional)</span>
              <select value={gastoBarco} onChange={(e) => setGastoBarco(e.target.value)} className={`${claseInput} w-full`}>
                <option value="">General (sin barco)</option>
                {barcos.map((b) => (
                  <option key={b.id} value={b.id}>{b.nombre}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">URL factura (opcional)</span>
              <input value={gastoFactura} onChange={(e) => setGastoFactura(e.target.value)} placeholder="https://…" className={`${claseInput} w-full`} />
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Notas</span>
              <input value={gastoNotas} onChange={(e) => setGastoNotas(e.target.value)} className={`${claseInput} w-full`} />
            </label>
            <button type="submit" disabled={procesando === "gasto"} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-lux-sea px-4 py-2 text-sm font-bold text-white disabled:opacity-60 sm:col-span-2 xl:w-auto">
              {procesando === "gasto" ? <LoaderCircle className="animate-spin" size={15} /> : <Plus size={15} />} Añadir gasto
            </button>
          </form>
        </section>

        <section data-seccion-tour="formulario-pago-empleado" className="card-luxury rounded-2xl p-4 md:p-5">
          <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
            <Banknote size={13} className="text-lux-sea" /> Registrar pago a empleado
          </p>
          <form onSubmit={handlePago} className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Trabajador</span>
              <select value={pagoEmpleado} onChange={(e) => setPagoEmpleado(e.target.value)} required className={`${claseInput} w-full`}>
                <option value="">Elige trabajador…</option>
                {trabajadores.map((t) => (
                  <option key={t.id} value={t.id}>{t.nombre}{t.puesto ? ` · ${t.puesto}` : ""}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Tipo</span>
              <select value={pagoTipo} onChange={(e) => setPagoTipo(e.target.value as TipoPagoEmpleado)} className={`${claseInput} w-full`}>
                {TIPOS_PAGO_EMPLEADO.map((tipo) => (
                  <option key={tipo} value={tipo}>{tipo}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Importe (€)</span>
              <input value={pagoImporte} onChange={(e) => setPagoImporte(e.target.value)} required inputMode="decimal" placeholder="1.500,00" className={`${claseInput} w-full`} />
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Concepto</span>
              <input value={pagoConcepto} onChange={(e) => setPagoConcepto(e.target.value)} required placeholder="Ej. Nómina junio" className={`${claseInput} w-full`} />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Fecha de pago</span>
              <input type="date" value={pagoFecha} onChange={(e) => setPagoFecha(e.target.value)} required className={`${claseInput} w-full`} />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Método</span>
              <input value={pagoMetodo} onChange={(e) => setPagoMetodo(e.target.value)} placeholder="Transferencia, efectivo…" className={`${claseInput} w-full`} />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Periodo desde</span>
              <input type="date" value={pagoDesde} onChange={(e) => setPagoDesde(e.target.value)} className={`${claseInput} w-full`} />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Periodo hasta</span>
              <input type="date" value={pagoHasta} onChange={(e) => setPagoHasta(e.target.value)} className={`${claseInput} w-full`} />
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Referencia externa</span>
              <input value={pagoReferencia} onChange={(e) => setPagoReferencia(e.target.value)} placeholder="N.º transferencia / recibo" className={`${claseInput} w-full`} />
            </label>
            <button type="submit" disabled={procesando === "pago"} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-lux-sea px-4 py-2 text-sm font-bold text-white disabled:opacity-60 sm:col-span-2 xl:w-auto">
              {procesando === "pago" ? <LoaderCircle className="animate-spin" size={15} /> : <Coins size={15} />} Registrar pago (pendiente)
            </button>
          </form>
        </section>
      </div>

      <section data-seccion-tour="resumen-categorias" className="card-luxury rounded-2xl p-4 md:p-5">
        <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
          <Receipt size={13} className="text-rose-600" /> Gastos por categoría (periodo)
        </p>
        {gastosPorCategoria.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">Sin gastos registrados en el periodo.</p>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {gastosPorCategoria.map(([categoria, importe]) => (
              <div key={categoria} className="flex items-baseline justify-between gap-2 rounded-xl border border-slate-900/10 bg-white px-3 py-2">
                <span className="capitalize text-sm font-bold text-lux-ink">{categoria}</span>
                <span className="font-bold text-rose-600">{formatearEuros(importe)}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <section data-seccion-tour="lista-gastos" className="card-luxury rounded-2xl p-4 md:p-5">
          <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
            <TrendingDown size={13} className="text-rose-600" /> Gastos ({gastosFiltrados.length})
          </p>
          {gastosFiltrados.length === 0 ? (
            <p className="mt-3 text-sm text-slate-400">Sin gastos en el periodo.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {gastosFiltrados.map((gasto) => (
                <div key={gasto.id} className="flex items-start justify-between gap-2 rounded-xl border border-slate-900/10 bg-white p-3">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-lux-ink">{gasto.concepto}</p>
                    <p className="text-xs text-slate-500">
                      {fechaLegible(gasto.fecha)} · {gasto.categoria} · {nombreBarco(gasto.barco_id)}
                      {gasto.factura_url ? " · " : ""}
                      {gasto.factura_url ? <a href={gasto.factura_url} target="_blank" rel="noreferrer" className="text-lux-sea underline">factura</a> : null}
                    </p>
                    {gasto.notas ? <p className="mt-0.5 text-xs text-slate-400">{gasto.notas}</p> : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-bold text-rose-600">-{formatearEuros(gasto.importe)}</span>
                    <button type="button" onClick={() => void accionGasto(gasto)} disabled={procesando === gasto.id} className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50 disabled:opacity-60" aria-label="Eliminar gasto">
                      {procesando === gasto.id ? <LoaderCircle className="animate-spin" size={14} /> : <Trash2 size={14} />}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section data-seccion-tour="lista-pagos-empleados" className="card-luxury rounded-2xl p-4 md:p-5">
          <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
            <Banknote size={13} className="text-lux-sea" /> Pagos a empleados ({pagosFiltrados.length})
          </p>
          {pagosFiltrados.length === 0 ? (
            <p className="mt-3 text-sm text-slate-400">Sin pagos registrados en el periodo. Crea el primero con el formulario de arriba.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {pagosFiltrados.map((pago) => (
                <div key={pago.id} className="rounded-xl border border-slate-900/10 bg-white p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-lux-ink">{nombreTrabajador(pago.empleado_id)} · {pago.concepto}</p>
                      <p className="text-xs text-slate-500">
                        {fechaLegible(pago.fecha_pago)} · {pago.tipo}
                        {pago.metodo_pago ? ` · ${pago.metodo_pago}` : ""}
                        {pago.periodo_desde || pago.periodo_hasta ? ` · ${fechaLegible(pago.periodo_desde)} → ${fechaLegible(pago.periodo_hasta)}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 font-bold text-lux-ink">{formatearEuros(pago.importe)}</span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        pago.estado === "pagado"
                          ? "bg-emerald-100 text-emerald-700"
                          : pago.estado === "cancelado"
                            ? "bg-slate-200 text-slate-500"
                            : "bg-amber-100 text-amber-700"
                      }`}
                    >
                      {pago.estado}
                    </span>
                    {pago.estado === "pendiente" && (
                      <>
                        <button
                          type="button"
                          onClick={() => void accionPago(pago, "pagado")}
                          disabled={procesando === pago.id}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60"
                        >
                          {procesando === pago.id ? <LoaderCircle className="animate-spin" size={13} /> : <Check size={13} />} Marcar pagado
                        </button>
                        <button
                          type="button"
                          onClick={() => void accionPago(pago, "cancelar")}
                          disabled={procesando === pago.id}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 disabled:opacity-60"
                        >
                          <X size={13} /> Cancelar
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => void accionPago(pago, "eliminar")}
                      disabled={procesando === pago.id}
                      className="ml-auto inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50 disabled:opacity-60"
                      aria-label="Eliminar pago a empleado"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

