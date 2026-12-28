"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { CalendarPlus, Loader2, X } from "lucide-react";
import { createClient } from "@/utils/client";
import { crearReservaManual } from "@/app/actions/reservas-historicas";
import { consultarFranjasDisponibles } from "@/app/actions/franjas";
import { ordenarFranjasPorHora, type FranjaHoraria } from "@/utils/franjas";

/**
 * Alta manual de reservas vivas (temporada 2027 en adelante) para el
 * administrador de plataforma y cualquier miembro activo de la empresa armadora
 * dueña del barco (migración `0051`).
 *
 * Al elegir barco y fecha se cargan las franjas oficiales del tramo de
 * temporada vigente (`temporada_tramos` / `temporada_tramos_franjas`) vía
 * `consultarFranjasDisponibles`; solo si la fecha cae fuera de todo tramo se
 * usa el catálogo general del barco.
 *
 * La validación de negocio vive en `crearReservaManual`: permiso, fecha de hoy
 * o futura, franja del catálogo vigente del barco, cliente existente o alta,
 * sin choque con reservas vivas y bloqueo de la franja en `disponibilidad`.
 * Este modal solo recoge los datos y muestra el error tal cual.
 */

type BarcoOpcion = { id: string; nombre: string };
type ClienteOpcion = { id: string; nombre: string; apellidos: string; email: string | null };
type EstadoManual = "pendiente_pago" | "confirmada" | "pagada";
/** 0053: monedas soportadas (se guardan en mayúsculas; Stripe las recibe en minúsculas). */
type Moneda = "EUR" | "USD" | "GBP";

const ESTADOS_MANUALES: { valor: EstadoManual; etiqueta: string }[] = [
  { valor: "confirmada", etiqueta: "Confirmada" },
  { valor: "pendiente_pago", etiqueta: "Pendiente de pago" },
  { valor: "pagada", etiqueta: "Pagada" },
];

const MONEDAS: { valor: Moneda; etiqueta: string }[] = [
  { valor: "EUR", etiqueta: "EUR (€)" },
  { valor: "USD", etiqueta: "USD ($)" },
  { valor: "GBP", etiqueta: "GBP (£)" },
];

const CLASE_INPUT =
  "w-full rounded-md border border-white/10 bg-white px-3 py-2 text-sm text-lux-ink outline-none focus:border-blue-500";
const CLASE_LABEL = "mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-400";

export default function AltaReservaManual({
  abierto,
  onCerrar,
  onCreada,
}: {
  abierto: boolean;
  onCerrar: () => void;
  /** Refresca tabla/calendario y KPI tras crear la reserva. */
  onCreada: () => void | Promise<void>;
}) {
  const [barcos, setBarcos] = useState<BarcoOpcion[]>([]);
  const [clientes, setClientes] = useState<ClienteOpcion[]>([]);
  const [cargandoCatalogos, setCargandoCatalogos] = useState(false);

  const [barcoId, setBarcoId] = useState("");
  const [fecha, setFecha] = useState("");
  const [franjas, setFranjas] = useState<FranjaHoraria[]>([]);
  const [cargandoFranjas, setCargandoFranjas] = useState(false);
  const [claveFranja, setClaveFranja] = useState("");

  const [clienteId, setClienteId] = useState("");
  const [clienteNombre, setClienteNombre] = useState("");
  const [clienteApellidos, setClienteApellidos] = useState("");
  const [clienteEmail, setClienteEmail] = useState("");
  const [clienteTelefono, setClienteTelefono] = useState("");

  const [total, setTotal] = useState("");
  const [moneda, setMoneda] = useState<Moneda>("EUR");
  const [estado, setEstado] = useState<EstadoManual>("confirmada");
  const [notas, setNotas] = useState("");
  const [capitanNombre, setCapitanNombre] = useState("");
  // 0053: por defecto el contrato se da por firmado fuera de la plataforma y el
  // QR de embarque queda disponible al instante.
  const [contratoExterno, setContratoExterno] = useState(true);

  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reiniciar = useCallback(() => {
    setBarcoId("");
    setFecha("");
    setClaveFranja("");
    setFranjas([]);
    setClienteId("");
    setClienteNombre("");
    setClienteApellidos("");
    setClienteEmail("");
    setClienteTelefono("");
    setTotal("");
    setMoneda("EUR");
    setEstado("confirmada");
    setNotas("");
    setCapitanNombre("");
    setContratoExterno(true);
    setError(null);
  }, []);

  const cerrar = useCallback(() => {
    if (guardando) return;
    reiniciar();
    onCerrar();
  }, [guardando, onCerrar, reiniciar]);

  // Catálogos (barcos visibles y clientes visibles) al abrir el modal.
  useEffect(() => {
    if (!abierto) return;
    let activo = true;
    const cargar = async () => {
      setCargandoCatalogos(true);
      const supabase = createClient();
      const [barcosRes, clientesRes] = await Promise.all([
        // 0058: los barcos históricos importados no reciben altas manuales.
        supabase
          .from("barcos")
          .select("id, nombre")
          .eq("es_historico", false)
          .order("nombre", { ascending: true }),
        supabase.from("clientes").select("id, nombre, apellidos, email").order("nombre", { ascending: true }),
      ]);
      if (!activo) return;
      setBarcos((barcosRes.data ?? []) as BarcoOpcion[]);
      setClientes((clientesRes.data ?? []) as ClienteOpcion[]);
      if (barcosRes.error) setError(barcosRes.error.message);
      setCargandoCatalogos(false);
    };
    void cargar();
    return () => {
      activo = false;
    };
  }, [abierto]);

  // Franjas del catálogo vigente del barco para la fecha elegida. Sin barco o
  // fecha se oculta la lista anterior en vez de limpiar estado dentro del
  // efecto (lo exige `react-hooks/set-state-in-effect`).
  useEffect(() => {
    if (!abierto || barcoId === "" || fecha === "") return;
    let activo = true;
    const cargar = async () => {
      setCargandoFranjas(true);
      const resultado = await consultarFranjasDisponibles({ barcoId, fecha });
      if (!activo) return;
      setCargandoFranjas(false);
      if (!resultado.ok) {
        setFranjas([]);
        setClaveFranja("");
        setError(resultado.error);
        return;
      }
      setFranjas(resultado.data);
      setClaveFranja((actual) =>
        resultado.data.some((franja) => franja.clave === actual)
          ? actual
          : resultado.data.length === 1
            ? resultado.data[0].clave
            : ""
      );
    };
    void cargar();
    return () => {
      activo = false;
    };
  }, [abierto, barcoId, fecha]);

  const franjasMostradas = barcoId === "" || fecha === "" ? [] : ordenarFranjasPorHora(franjas);
  /** Las franjas del tramo de temporada (0043) llegan con id `tramo-…`. */
  const franjasDelTramo =
    franjasMostradas.length > 0 && franjasMostradas.every((franja) => franja.id.startsWith("tramo-"));

  const crear = async () => {
    setError(null);
    if (barcoId === "") return setError("Elige el barco.");
    if (fecha === "") return setError("Elige la fecha del servicio.");
    if (claveFranja === "") return setError("Elige la franja horaria.");
    const esNuevoCliente = clienteId === "";
    if (esNuevoCliente && clienteNombre.trim() === "") {
      return setError("Elige un cliente existente o escribe el nombre del nuevo.");
    }

    setGuardando(true);
    const respuesta = await crearReservaManual({
      barcoId,
      fecha,
      claveFranja,
      total,
      estado,
      clienteId: esNuevoCliente ? null : clienteId,
      clienteNombre: esNuevoCliente ? clienteNombre : "",
      clienteApellidos: esNuevoCliente ? clienteApellidos : "",
      clienteEmail: esNuevoCliente ? clienteEmail : "",
      clienteTelefono: esNuevoCliente ? clienteTelefono : "",
      notas,
      capitanNombre,
      contratoFirmadoExternamente: contratoExterno,
      moneda,
    });
    setGuardando(false);

    if (!respuesta.ok) {
      setError(respuesta.error);
      return;
    }

    toast.success(
      respuesta.data.contratoExterno
        ? "Reserva creada: la franja queda bloqueada y el QR de embarque ya está disponible."
        : "Reserva creada: la franja queda bloqueada para esa fecha."
    );
    reiniciar();
    await onCreada();
    onCerrar();
  };

  if (!abierto) return null;

  const fechaHoy = new Date().toISOString().slice(0, 10);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Nueva reserva manual"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        data-seccion-tour="alta-manual"
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0f172a]/95 shadow-2xl backdrop-blur-2xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-white/10 bg-white/5 p-5 md:p-6">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-white">Nueva reserva manual</h2>
            <p className="mt-1 text-sm text-slate-400">
              Alta directa para 2027 en adelante: bloquea la franja en el calendario sin pasar por
              propuesta ni pago online. Las franjas salen del tramo de temporada vigente para la
              fecha elegida.
            </p>
          </div>
          <button
            type="button"
            onClick={cerrar}
            aria-label="Cerrar alta manual"
            className="text-slate-400 transition-colors hover:text-white"
          >
            <X size={24} />
          </button>
        </div>

        <div className="custom-scrollbar flex-1 space-y-4 overflow-y-auto p-5 md:p-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="manual-barco" className={CLASE_LABEL}>
                Barco
              </label>
              <select
                id="manual-barco"
                value={barcoId}
                onChange={(evento) => {
                  setBarcoId(evento.target.value);
                  setClaveFranja("");
                  setFranjas([]);
                }}
                disabled={cargandoCatalogos}
                className={CLASE_INPUT}
              >
                <option value="">— Elige barco —</option>
                {barcos.map((barco) => (
                  <option key={barco.id} value={barco.id}>
                    {barco.nombre}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="manual-fecha" className={CLASE_LABEL}>
                Fecha del servicio
              </label>
              <input
                id="manual-fecha"
                type="date"
                min={fechaHoy}
                value={fecha}
                onChange={(evento) => {
                  setFecha(evento.target.value);
                  setClaveFranja("");
                  setFranjas([]);
                }}
                className={CLASE_INPUT}
              />
            </div>
          </div>

          <div>
            <label htmlFor="manual-franja" className={CLASE_LABEL}>
              Franja horaria
            </label>
            <select
              id="manual-franja"
              value={claveFranja}
              onChange={(evento) => setClaveFranja(evento.target.value)}
              disabled={barcoId === "" || fecha === "" || cargandoFranjas}
              className={CLASE_INPUT}
            >
              <option value="">
                {barcoId === "" || fecha === ""
                  ? "Elige barco y fecha primero"
                  : cargandoFranjas
                    ? "Cargando franjas…"
                    : franjasMostradas.length === 0
                      ? "Este barco no tiene franjas para esa fecha"
                      : "— Elige franja —"}
              </option>
              {franjasMostradas.map((franja) => (
                <option key={franja.id} value={franja.clave}>
                  {franja.nombre}
                  {franja.puerto ? ` · ${franja.puerto}` : ""} ({franja.horaInicio}-{franja.horaFin})
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-400">
              {franjasDelTramo
                ? "Horario oficial del tramo de temporada vigente para esa fecha."
                : "Si la fecha cae fuera de todo tramo de temporada, se usa el catálogo general de franjas del barco."}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/5 p-4">
            <div>
              <label htmlFor="manual-cliente" className={CLASE_LABEL}>
                Cliente
              </label>
              <select
                id="manual-cliente"
                value={clienteId}
                onChange={(evento) => setClienteId(evento.target.value)}
                disabled={cargandoCatalogos}
                className={CLASE_INPUT}
              >
                <option value="">+ Cliente nuevo (escribir datos)</option>
                {clientes.map((cliente) => (
                  <option key={cliente.id} value={cliente.id}>
                    {`${cliente.nombre} ${cliente.apellidos}`.trim()}
                    {cliente.email ? ` · ${cliente.email}` : ""}
                  </option>
                ))}
              </select>
            </div>

            {clienteId === "" && (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  value={clienteNombre}
                  aria-label="Nombre del cliente"
                  placeholder="Nombre *"
                  onChange={(evento) => setClienteNombre(evento.target.value)}
                  className={CLASE_INPUT}
                />
                <input
                  type="text"
                  value={clienteApellidos}
                  aria-label="Apellidos del cliente"
                  placeholder="Apellidos"
                  onChange={(evento) => setClienteApellidos(evento.target.value)}
                  className={CLASE_INPUT}
                />
                <input
                  type="email"
                  value={clienteEmail}
                  aria-label="Email del cliente"
                  placeholder="Email (opcional)"
                  onChange={(evento) => setClienteEmail(evento.target.value)}
                  className={CLASE_INPUT}
                />
                <input
                  type="tel"
                  value={clienteTelefono}
                  aria-label="Teléfono del cliente"
                  placeholder="Teléfono (opcional)"
                  onChange={(evento) => setClienteTelefono(evento.target.value)}
                  className={CLASE_INPUT}
                />
                <p className="text-[11px] text-slate-400 sm:col-span-2">
                  Si ya existe un cliente con ese email o teléfono se reutiliza su ficha en lugar de
                  duplicarla.
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div>
              <label htmlFor="manual-total" className={CLASE_LABEL}>
                Total ({moneda})
              </label>
              <input
                id="manual-total"
                type="text"
                inputMode="decimal"
                value={total}
                placeholder="1250 o 1.250,50"
                onChange={(evento) => setTotal(evento.target.value)}
                className={CLASE_INPUT}
              />
            </div>
            <div>
              <label htmlFor="manual-moneda" className={CLASE_LABEL}>
                Moneda
              </label>
              <select
                id="manual-moneda"
                value={moneda}
                onChange={(evento) => setMoneda(evento.target.value as Moneda)}
                className={CLASE_INPUT}
              >
                {MONEDAS.map((opcion) => (
                  <option key={opcion.valor} value={opcion.valor}>
                    {opcion.etiqueta}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="manual-estado" className={CLASE_LABEL}>
                Estado
              </label>
              <select
                id="manual-estado"
                value={estado}
                onChange={(evento) => setEstado(evento.target.value as EstadoManual)}
                className={CLASE_INPUT}
              >
                {ESTADOS_MANUALES.map((opcion) => (
                  <option key={opcion.valor} value={opcion.valor}>
                    {opcion.etiqueta}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="manual-notas" className={CLASE_LABEL}>
                Notas
              </label>
              <input
                id="manual-notas"
                type="text"
                value={notas}
                placeholder="Opcional"
                onChange={(evento) => setNotas(evento.target.value)}
                className={CLASE_INPUT}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="manual-capitan" className={CLASE_LABEL}>
                Capitán de la salida
              </label>
              <input
                id="manual-capitan"
                type="text"
                value={capitanNombre}
                placeholder="Nombre del capitán (opcional)"
                onChange={(evento) => setCapitanNombre(evento.target.value)}
                className={CLASE_INPUT}
              />
            </div>
            <label className="flex cursor-pointer items-start gap-2 self-end rounded-md border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={contratoExterno}
                onChange={(evento) => setContratoExterno(evento.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/30 accent-lux-sea"
              />
              <span>
                <span className="block font-semibold text-white">
                  Contrato ya firmado externamente
                </span>
                Con la casilla marcada el QR de embarque queda disponible al instante; desmárcala si
                el cliente debe firmar el contrato en su portal.
              </span>
            </label>
          </div>

          {error && (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
              {error}
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-white/10 bg-white/5 p-4 md:px-6">
          <button
            type="button"
            onClick={cerrar}
            disabled={guardando}
            className="rounded-xl border border-white/20 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-white/10 disabled:opacity-60"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={crear}
            disabled={guardando}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-lux-sea to-lux-turquoise px-4 py-2 text-sm font-bold text-white shadow-[var(--shadow-glow-sea)] transition-all hover:-translate-y-0.5 disabled:opacity-60"
          >
            {guardando ? <Loader2 size={16} className="animate-spin" /> : <CalendarPlus size={16} />}
            Crear reserva
          </button>
        </div>
      </motion.div>
    </div>
  );
}
