"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { createClient } from "@/utils/client";
import type { Database } from "@/utils/database.types";
import { toast } from "sonner";
import {
  BadgeCheck,
  Building2,
  CalendarDays,
  CircleDashed,
  Handshake,
  LoaderCircle,
  PenLine,
  Plus,
  Save,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  consultarContrapartesAcuerdos,
  crearAgenciaColaboradora,
  firmarAcuerdoAgencia,
  guardarCondicionesAcuerdo,
} from "@/app/actions/acuerdos";
import { obtenerContextoSesion } from "@/app/actions/sesion";
import { tieneTipo, type ContextoSesion } from "@/utils/sesion";
import {
  BASES_COMISIONABLES,
  acuerdoFirmado,
  acuerdoFirmadoPorAgencia,
  acuerdoFirmadoPorArmador,
  agruparAcuerdosPorPar,
  etiquetaBaseComisionable,
  type BaseComisionableAgencia,
} from "@/utils/acuerdos";
import PageHeaderNautico from "../components/PageHeaderNautico";
import { useIdioma } from "../components/IdiomaProvider";

/**
 * Acuerdos armador ↔ agencia **firmables** (0047).
 *
 * - El armador edita las condiciones (`pct_comision`, `base_comisionable`,
 *   `puede_cobrar_deposito`, `condiciones_texto`) y firma.
 * - La agencia lee las condiciones y firma solo cuando el armador ya firmó.
 * - Cualquier cambio en las condiciones reinicia las firmas (lo aplica la
 *   Server Action `guardarCondicionesAcuerdo`).
 * - Sin las dos firmas no se pueden retener franjas (TBC) ni declarar depósitos.
 */

type Acuerdo = Database["public"]["Tables"]["acuerdos_agencia"]["Row"];

const CAMPO =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-lux-ink outline-none transition focus:border-lux-turquoise focus:ring-2 focus:ring-lux-turquoise/20";
const ETIQUETA = "mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500";

function baseSegura(valor: string | null): BaseComisionableAgencia {
  const encontrada = BASES_COMISIONABLES.find((opcion) => opcion.valor === valor);
  return encontrada ? encontrada.valor : "solo_barco";
}

/** Fecha corta de firma (día mes año) en el idioma activo. */
function fechaFirma(iso: string | null, locale: string): string {
  if (!iso) return "";
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return "";
  return fecha.toLocaleDateString(locale, { day: "2-digit", month: "short", year: "numeric" });
}

export default function AcuerdosClient() {
  const supabase = useMemo(() => createClient(), []);
  const { idioma, t } = useIdioma();

  const [contexto, setContexto] = useState<ContextoSesion | null>(null);
  const [acuerdos, setAcuerdos] = useState<Acuerdo[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [pct, setPct] = useState("");
  const [base, setBase] = useState<BaseComisionableAgencia>("solo_barco");
  const [puedeDeposito, setPuedeDeposito] = useState(false);
  const [condicionesTexto, setCondicionesTexto] = useState("");
  const [guardando, setGuardando] = useState<string | null>(null);
  const [firmando, setFirmando] = useState<string | null>(null);

  // Vista bilateral: nombres de armador / agencia y de los barcos autorizados.
  const [contrapartes, setContrapartes] = useState<{
    empresas: Record<string, string>;
    barcos: Record<string, string>;
  }>({ empresas: {}, barcos: {} });

  // Alta de agencia colaboradora (solo armador / admin de plataforma).
  const [mostrandoNueva, setMostrandoNueva] = useState(false);
  const [agenciaNombre, setAgenciaNombre] = useState("");
  const [responsableNombre, setResponsableNombre] = useState("");
  const [responsableEmail, setResponsableEmail] = useState("");
  const [responsablePassword, setResponsablePassword] = useState("");
  const [nuevaPct, setNuevaPct] = useState("10");
  const [nuevaBase, setNuevaBase] = useState<BaseComisionableAgencia>("solo_barco");
  const [nuevaDeposito, setNuevaDeposito] = useState(false);
  const [nuevaTexto, setNuevaTexto] = useState("");
  const [nuevaFlotaCompleta, setNuevaFlotaCompleta] = useState(true);
  const [nuevaBarcos, setNuevaBarcos] = useState<string[]>([]);
  const [barcosArmador, setBarcosArmador] = useState<{ id: string; nombre: string }[]>([]);
  const [cargandoBarcos, setCargandoBarcos] = useState(false);
  const [creando, setCreando] = useState(false);

  // Sin `setCargando(true)` al inicio: la carga inicial nace en `true` y las
  // recargas tras firmar no deben disparar un setState síncrono en el efecto.
  const cargar = useCallback(async () => {
    setError(null);

    const [contextoActual, acuerdosRes, contrapartesRes] = await Promise.all([
      obtenerContextoSesion(),
      supabase.from("acuerdos_agencia").select("*").order("created_at", { ascending: false }),
      consultarContrapartesAcuerdos(),
    ]);

    setContexto(contextoActual);

    if (acuerdosRes.error) {
      setError(acuerdosRes.error.message);
      setAcuerdos([]);
    } else {
      setAcuerdos(acuerdosRes.data ?? []);
    }

    if (contrapartesRes.ok) setContrapartes(contrapartesRes.data);

    setCargando(false);
  }, [supabase]);

  useEffect(() => {
    const cargarInicial = async () => {
      await cargar();
    };
    void cargarInicial();
  }, [cargar]);

  const empresaActiva = contexto?.empresaActiva ?? null;
  const esArmador = tieneTipo(empresaActiva, "armador");
  const esAgencia = tieneTipo(empresaActiva, "agencia");
  // 0048: un acuerdo por par (armador, agencia). Si la base de datos aún
  // arrastra filas duplicadas heredadas, la pantalla muestra solo la preferente.
  const visibles = useMemo(() => {
    const deMiEmpresa = empresaActiva
      ? acuerdos.filter(
          (a) => a.armador_id === empresaActiva.empresaId || a.agencia_id === empresaActiva.empresaId
        )
      : acuerdos;
    return agruparAcuerdosPorPar(deMiEmpresa);
  }, [acuerdos, empresaActiva]);

  const abrirEdicion = (acuerdo: Acuerdo) => {
    setEditando(acuerdo.id);
    setPct(String(acuerdo.pct_comision ?? ""));
    setBase(baseSegura(acuerdo.base_comisionable));
    setPuedeDeposito(Boolean(acuerdo.puede_cobrar_deposito));
    setCondicionesTexto(acuerdo.condiciones_texto ?? "");
  };

  const handleGuardar = async (acuerdoId: string, firmar: boolean) => {
    const valorPct = Number(pct.replace(",", "."));
    if (!Number.isFinite(valorPct) || valorPct < 0 || valorPct > 100) {
      toast.error(t("acuerdos.pct-invalido"));
      return;
    }

    setGuardando(acuerdoId);
    const resultado = await guardarCondicionesAcuerdo({
      acuerdoId,
      pctComision: valorPct,
      baseComisionable: base,
      puedeCobrarDeposito: puedeDeposito,
      condicionesTexto: condicionesTexto.trim(),
      firmar,
    });
    setGuardando(null);

    if (!resultado.ok) {
      toast.error(resultado.error);
      return;
    }

    if (firmar) {
      toast.success(t("acuerdos.toast-firma-armador"));
    } else if (resultado.data.firmasReiniciadas) {
      toast.success(t("acuerdos.toast-guardado-firmas"));
    } else {
      toast.success(t("acuerdos.toast-guardado"));
    }

    setEditando(null);
    await cargar();
  };

  const handleFirmarAgencia = async (acuerdoId: string) => {
    setFirmando(acuerdoId);
    const resultado = await firmarAcuerdoAgencia({ acuerdoId });
    setFirmando(null);

    if (!resultado.ok) {
      toast.error(resultado.error);
      return;
    }

    toast.success(t("acuerdos.toast-firma-agencia"));
    await cargar();
  };

  const abrirNuevaAgencia = async () => {
    setMostrandoNueva(true);
    setAgenciaNombre("");
    setResponsableNombre("");
    setResponsableEmail("");
    setResponsablePassword("");
    setNuevaPct("10");
    setNuevaBase("solo_barco");
    setNuevaDeposito(false);
    setNuevaTexto("");
    setNuevaFlotaCompleta(true);
    setNuevaBarcos([]);

    if (barcosArmador.length > 0 || !empresaActiva) return;

    setCargandoBarcos(true);
    // 0058: los barcos históricos importados no se firman en acuerdos de agencia.
    const { data, error: errorBarcos } = await supabase
      .from("barcos")
      .select("id, nombre")
      .eq("empresa_id", empresaActiva.empresaId)
      .eq("es_historico", false)
      .order("nombre", { ascending: true });
    setCargandoBarcos(false);

    if (errorBarcos) {
      toast.error(errorBarcos.message);
      return;
    }
    setBarcosArmador(data ?? []);
  };

  const alternarBarcoNuevo = (barcoId: string) => {
    setNuevaBarcos((actuales) =>
      actuales.includes(barcoId)
        ? actuales.filter((id) => id !== barcoId)
        : [...actuales, barcoId]
    );
  };

  const handleCrearAgencia = async (evento: FormEvent) => {
    evento.preventDefault();

    const valorPct = Number(nuevaPct.replace(",", "."));
    if (!Number.isFinite(valorPct) || valorPct < 0 || valorPct > 100) {
      toast.error(t("acuerdos.pct-invalido"));
      return;
    }

    setCreando(true);
    const resultado = await crearAgenciaColaboradora({
      nombre: agenciaNombre,
      email: responsableEmail,
      password: responsablePassword,
      nombreResponsable: responsableNombre,
      pctComision: valorPct,
      baseComisionable: nuevaBase,
      puedeCobrarDeposito: nuevaDeposito,
      condicionesTexto: nuevaTexto,
      flotaCompleta: nuevaFlotaCompleta,
      barcos: nuevaFlotaCompleta ? [] : nuevaBarcos,
    });
    setCreando(false);

    if (!resultado.ok) {
      toast.error(resultado.error);
      return;
    }

    toast.success(
      resultado.data.agenciaCreada
        ? t("acuerdos.toast-agencia-creada")
        : t("acuerdos.toast-acuerdo-creado")
    );
    setMostrandoNueva(false);
    setBarcosArmador([]);
    await cargar();
  };

  return (
    <div className="space-y-6">
      <PageHeaderNautico
        eyebrow={t("acuerdos.eyebrow")}
        titulo={t("acuerdos.titulo")}
        subtitulo={t("acuerdos.subtitulo")}
        icono={Handshake}
        acciones={
          <div className="flex flex-wrap items-center gap-2">
            {esArmador && (
              <button
                type="button"
                data-seccion-tour="nueva-agencia-colaboradora"
                onClick={() => void abrirNuevaAgencia()}
                className="btn-lux inline-flex items-center gap-2"
              >
                {mostrandoNueva ? <X size={15} /> : <Plus size={15} />}
                {t("acuerdos.nueva-agencia")}
              </button>
            )}
            <Link href="/dashboard/calendar" className="btn-lux-ghost inline-flex items-center gap-2">
              <CalendarDays size={15} />
              {t("acuerdos.ir-calendario")}
            </Link>
          </div>
        }
      />

      {mostrandoNueva && (
        <form
          data-seccion-tour="form-nueva-agencia"
          onSubmit={(evento) => void handleCrearAgencia(evento)}
          className="surface space-y-3 rounded-2xl p-5"
        >
          <div>
            <p className="font-semibold text-white">{t("acuerdos.nueva-agencia-titulo")}</p>
            <p className="mt-0.5 text-xs text-slate-400">{t("acuerdos.nueva-agencia-ayuda")}</p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className={ETIQUETA} htmlFor="nueva-agencia-nombre">
                {t("acuerdos.agencia-nombre")}
              </label>
              <input
                id="nueva-agencia-nombre"
                type="text"
                required
                value={agenciaNombre}
                onChange={(e) => setAgenciaNombre(e.target.value)}
                placeholder={t("acuerdos.agencia-nombre-placeholder")}
                className={CAMPO}
              />
            </div>
            <div>
              <label className={ETIQUETA} htmlFor="nueva-agencia-pct">
                {t("acuerdos.comision")}
              </label>
              <input
                id="nueva-agencia-pct"
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={nuevaPct}
                onChange={(e) => setNuevaPct(e.target.value)}
                className={CAMPO}
              />
            </div>
            <div>
              <label className={ETIQUETA} htmlFor="nueva-agencia-base">
                {t("acuerdos.base")}
              </label>
              <select
                id="nueva-agencia-base"
                value={nuevaBase}
                onChange={(e) => setNuevaBase(baseSegura(e.target.value))}
                className={CAMPO}
              >
                {BASES_COMISIONABLES.map((opcion) => (
                  <option key={opcion.valor} value={opcion.valor}>
                    {etiquetaBaseComisionable(opcion.valor, idioma)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex items-start gap-2 text-sm text-sky-100/85">
            <input
              type="checkbox"
              checked={nuevaDeposito}
              onChange={(e) => setNuevaDeposito(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-lux-turquoise"
            />
            {t("acuerdos.puede-deposito")}
          </label>

          <label className="flex items-start gap-2 text-sm text-sky-100/85">
            <input
              type="checkbox"
              checked={nuevaFlotaCompleta}
              onChange={(e) => setNuevaFlotaCompleta(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-lux-turquoise"
            />
            {t("acuerdos.flota-completa-check")}
          </label>

          {!nuevaFlotaCompleta && (
            <div className="rounded-xl border border-white/10 bg-white/5 p-3">
              <p className={ETIQUETA}>{t("acuerdos.barcos-autorizados")}</p>
              {cargandoBarcos ? (
                <p className="text-xs text-slate-400">{t("acuerdos.cargando-barcos")}</p>
              ) : barcosArmador.length === 0 ? (
                <p className="text-xs text-slate-400">{t("acuerdos.sin-barcos-propios")}</p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {barcosArmador.map((barco) => (
                    <label
                      key={barco.id}
                      className="flex items-center gap-2 text-sm text-sky-100/85"
                    >
                      <input
                        type="checkbox"
                        checked={nuevaBarcos.includes(barco.id)}
                        onChange={() => alternarBarcoNuevo(barco.id)}
                        className="h-4 w-4 accent-lux-turquoise"
                      />
                      <span className="truncate">{barco.nombre}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}

          <div>
            <label className={ETIQUETA} htmlFor="nueva-agencia-texto">
              {t("acuerdos.condiciones")}
            </label>
            <textarea
              id="nueva-agencia-texto"
              rows={3}
              value={nuevaTexto}
              onChange={(e) => setNuevaTexto(e.target.value)}
              placeholder={t("acuerdos.condiciones-placeholder")}
              className={CAMPO}
            />
          </div>

          <div className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-3">
            <div>
              <p className="text-sm font-semibold text-white">
                {t("acuerdos.responsable-titulo")}
              </p>
              <p className="mt-0.5 text-xs text-slate-400">{t("acuerdos.responsable-ayuda")}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={ETIQUETA} htmlFor="nueva-agencia-responsable">
                  {t("acuerdos.responsable-nombre")}
                </label>
                <input
                  id="nueva-agencia-responsable"
                  type="text"
                  value={responsableNombre}
                  onChange={(e) => setResponsableNombre(e.target.value)}
                  className={CAMPO}
                />
              </div>
              <div>
                <label className={ETIQUETA} htmlFor="nueva-agencia-email">
                  {t("acuerdos.responsable-email")}
                </label>
                <input
                  id="nueva-agencia-email"
                  type="email"
                  autoComplete="off"
                  value={responsableEmail}
                  onChange={(e) => setResponsableEmail(e.target.value)}
                  className={CAMPO}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={ETIQUETA} htmlFor="nueva-agencia-password">
                  {t("acuerdos.responsable-password")}
                </label>
                <input
                  id="nueva-agencia-password"
                  type="password"
                  autoComplete="new-password"
                  value={responsablePassword}
                  onChange={(e) => setResponsablePassword(e.target.value)}
                  className={CAMPO}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              data-seccion-tour="guardar-nueva-agencia"
              disabled={creando || (!nuevaFlotaCompleta && nuevaBarcos.length === 0)}
              className="btn-lux inline-flex items-center gap-2 text-xs disabled:opacity-50"
            >
              {creando ? (
                <LoaderCircle size={14} className="animate-spin" />
              ) : (
                <Building2 size={14} />
              )}
              {creando ? t("acuerdos.creando") : t("acuerdos.crear-agencia")}
            </button>
            <button
              type="button"
              onClick={() => setMostrandoNueva(false)}
              disabled={creando}
              className="text-xs font-medium text-sky-200/70 underline-offset-2 hover:underline disabled:opacity-50"
            >
              {t("boton.cancelar")}
            </button>
          </div>
        </form>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/60 bg-red-500/10 p-4 text-sm text-red-400">
          Error: {error}
        </div>
      )}

      {cargando ? (
        <div className="surface flex items-center justify-center gap-2 rounded-2xl p-8 text-sm text-slate-400">
          <LoaderCircle className="animate-spin" size={18} />
          {t("acuerdos.cargando")}
        </div>
      ) : visibles.length === 0 ? (
        <div className="surface rounded-2xl p-8 text-center text-sm text-slate-400">
          {t("acuerdos.vacio")}
        </div>
      ) : (
        <div data-seccion-tour="lista-acuerdos" className="space-y-3">
          {visibles.map((acuerdo) => {
            const soyArmador = acuerdo.armador_id === empresaActiva?.empresaId;
            const soyAgencia = acuerdo.agencia_id === empresaActiva?.empresaId;
            const enEdicion = editando === acuerdo.id;
            const puedeEditar = soyArmador && (esArmador || contexto?.esAdminPlataforma === true);
            const firmadoArmador = acuerdoFirmadoPorArmador(acuerdo);
            const firmadoAgencia = acuerdoFirmadoPorAgencia(acuerdo);
            const vigente = acuerdoFirmado(acuerdo);
            const puedeFirmar = esAgencia && soyAgencia && !vigente && firmadoArmador;
            const ocupado = guardando === acuerdo.id || firmando === acuerdo.id;
            const locale = idioma === "en" ? "en-GB" : "es-ES";
            const nombreArmador =
              contrapartes.empresas[acuerdo.armador_id] ??
              (soyArmador
                ? empresaActiva?.empresaNombre ?? t("acuerdos.armador")
                : t("acuerdos.armador"));
            const nombreAgencia =
              contrapartes.empresas[acuerdo.agencia_id] ??
              (soyAgencia
                ? empresaActiva?.empresaNombre ?? t("acuerdos.agencia")
                : t("acuerdos.agencia"));

            return (
              <article
                key={acuerdo.id}
                data-seccion-tour="tarjeta-acuerdo"
                className="card-luxury card-luxury-hover space-y-4 rounded-2xl p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div
                    data-seccion-tour="vista-bilateral-acuerdo"
                    className="grid w-full min-w-0 gap-2 sm:flex-1 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-center"
                  >
                    <div
                      className={`min-w-0 rounded-xl border p-3 ${
                        soyArmador
                          ? "border-lux-turquoise/40 bg-lux-turquoise/10"
                          : "border-white/10 bg-white/5"
                      }`}
                    >
                      <p className="text-[10px] font-bold uppercase tracking-wider text-sky-200/70">
                        {t("acuerdos.armador")}
                        {soyArmador ? ` · ${t("acuerdos.tu")}` : ""}
                      </p>
                      <p className="mt-0.5 truncate text-sm font-semibold text-white">
                        {nombreArmador}
                      </p>
                    </div>
                    <Handshake size={18} className="mx-auto hidden text-lux-turquoise sm:block" />
                    <div
                      className={`min-w-0 rounded-xl border p-3 ${
                        soyAgencia
                          ? "border-lux-turquoise/40 bg-lux-turquoise/10"
                          : "border-white/10 bg-white/5"
                      }`}
                    >
                      <p className="text-[10px] font-bold uppercase tracking-wider text-sky-200/70">
                        {t("acuerdos.agencia")}
                        {soyAgencia ? ` · ${t("acuerdos.tu")}` : ""}
                      </p>
                      <p className="mt-0.5 truncate text-sm font-semibold text-white">
                        {nombreAgencia}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-blue-500/30 bg-blue-500/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-blue-300">
                      {Number(acuerdo.pct_comision ?? 0).toFixed(2)} % ·{" "}
                      {etiquetaBaseComisionable(acuerdo.base_comisionable, idioma)}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${
                        acuerdo.puede_cobrar_deposito
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                          : "border-slate-500/30 bg-slate-500/10 text-slate-300"
                      }`}
                    >
                      {acuerdo.puede_cobrar_deposito
                        ? t("acuerdos.puede-deposito")
                        : t("acuerdos.sin-deposito")}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-slate-400">
                  {acuerdo.flota_completa
                    ? t("acuerdos.flota-completa")
                    : acuerdo.barcos && acuerdo.barcos.length > 0
                      ? acuerdo.barcos
                          .map((barcoId) => contrapartes.barcos[barcoId] ?? barcoId.slice(0, 8))
                          .join(" · ")
                      : `${acuerdo.barcos?.length ?? 0} ${t("acuerdos.barcos")}`}
                </p>


                <div data-seccion-tour="firmas-acuerdo" className="grid gap-2 sm:grid-cols-3">
                  <span
                    className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                      firmadoArmador
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                        : "border-amber-500/30 bg-amber-500/10 text-amber-300"
                    }`}
                  >
                    {firmadoArmador ? <BadgeCheck size={14} /> : <CircleDashed size={14} />}
                    <span className="min-w-0 truncate">
                      {firmadoArmador ? t("acuerdos.firmado-armador") : t("acuerdos.falta-armador")}
                      {firmadoArmador && acuerdo.firmado_armador_nombre
                        ? ` · ${acuerdo.firmado_armador_nombre}`
                        : ""}
                      {firmadoArmador && acuerdo.firmado_armador_el
                        ? ` · ${fechaFirma(acuerdo.firmado_armador_el, locale)}`
                        : ""}
                    </span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                      firmadoAgencia
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                        : "border-amber-500/30 bg-amber-500/10 text-amber-300"
                    }`}
                  >
                    {firmadoAgencia ? <BadgeCheck size={14} /> : <CircleDashed size={14} />}
                    <span className="min-w-0 truncate">
                      {firmadoAgencia ? t("acuerdos.firmado-agencia") : t("acuerdos.falta-agencia")}
                      {firmadoAgencia && acuerdo.firmado_agencia_nombre
                        ? ` · ${acuerdo.firmado_agencia_nombre}`
                        : ""}
                      {firmadoAgencia && acuerdo.firmado_agencia_el
                        ? ` · ${fechaFirma(acuerdo.firmado_agencia_el, locale)}`
                        : ""}
                    </span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                      vigente
                        ? "border-lux-turquoise/40 bg-lux-turquoise/10 text-lux-aqua"
                        : "border-white/15 bg-white/5 text-slate-300"
                    }`}
                  >
                    <ShieldCheck size={14} />
                    {vigente ? t("acuerdos.vigente") : t("acuerdos.estado-firmas")}
                  </span>
                </div>

                <div data-seccion-tour="condiciones-acuerdo" className="space-y-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-sky-200/70">
                    {t("acuerdos.condiciones")}
                  </p>
                  {acuerdo.condiciones_texto ? (
                    <p className="whitespace-pre-line rounded-xl border border-white/10 bg-white/5 p-3 text-sm leading-relaxed text-sky-100/85">
                      {acuerdo.condiciones_texto}
                    </p>
                  ) : (
                    <p className="text-sm text-slate-400">{t("acuerdos.sin-condiciones")}</p>
                  )}
                </div>

                {vigente ? (
                  <p className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-200">
                    {t("acuerdos.aviso-vigente")}
                  </p>
                ) : null}
                {!vigente && soyArmador && firmadoArmador && !firmadoAgencia ? (
                  <p className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200">
                    {t("acuerdos.aviso-falta-agencia")}
                  </p>
                ) : null}
                {!vigente && soyAgencia && !firmadoArmador ? (
                  <p className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200">
                    {t("acuerdos.aviso-falta-armador")}
                  </p>
                ) : null}
                {vigente && !acuerdo.puede_cobrar_deposito ? (
                  <p className="rounded-xl border border-slate-500/25 bg-slate-500/10 px-3 py-2 text-xs font-medium text-slate-300">
                    {t("acuerdos.aviso-sin-deposito")}
                  </p>
                ) : null}

                {enEdicion ? (
                  <form
                    data-seccion-tour="edicion-acuerdo"
                    onSubmit={(evento) => evento.preventDefault()}
                    className="space-y-3 rounded-xl border border-white/10 bg-white/5 p-4"
                  >
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className={ETIQUETA} htmlFor={`acuerdo-pct-${acuerdo.id}`}>
                          {t("acuerdos.comision")}
                        </label>
                        <input
                          id={`acuerdo-pct-${acuerdo.id}`}
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          value={pct}
                          onChange={(e) => setPct(e.target.value)}
                          className={CAMPO}
                        />
                      </div>
                      <div>
                        <label className={ETIQUETA} htmlFor={`acuerdo-base-${acuerdo.id}`}>
                          {t("acuerdos.base")}
                        </label>
                        <select
                          id={`acuerdo-base-${acuerdo.id}`}
                          value={base}
                          onChange={(e) => setBase(baseSegura(e.target.value))}
                          className={CAMPO}
                        >
                          {BASES_COMISIONABLES.map((opcion) => (
                            <option key={opcion.valor} value={opcion.valor}>
                              {etiquetaBaseComisionable(opcion.valor, idioma)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <label className="flex items-start gap-2 text-sm text-sky-100/85">
                      <input
                        type="checkbox"
                        checked={puedeDeposito}
                        onChange={(e) => setPuedeDeposito(e.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-lux-turquoise"
                      />
                      {t("acuerdos.puede-deposito")}
                    </label>

                    <div>
                      <label className={ETIQUETA} htmlFor={`acuerdo-texto-${acuerdo.id}`}>
                        {t("acuerdos.condiciones")}
                      </label>
                      <textarea
                        id={`acuerdo-texto-${acuerdo.id}`}
                        rows={4}
                        value={condicionesTexto}
                        onChange={(e) => setCondicionesTexto(e.target.value)}
                        placeholder={t("acuerdos.condiciones-placeholder")}
                        className={CAMPO}
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleGuardar(acuerdo.id, false)}
                        disabled={ocupado}
                        className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20 disabled:opacity-50"
                      >
                        {guardando === acuerdo.id ? (
                          <LoaderCircle size={14} className="animate-spin" />
                        ) : (
                          <Save size={14} />
                        )}
                        {t("acuerdos.guardar")}
                      </button>
                      <button
                        type="button"
                        data-seccion-tour="firma-armador"
                        onClick={() => void handleGuardar(acuerdo.id, true)}
                        disabled={ocupado}
                        className="btn-lux inline-flex items-center gap-2 text-xs disabled:opacity-50"
                      >
                        {guardando === acuerdo.id ? (
                          <LoaderCircle size={14} className="animate-spin" />
                        ) : (
                          <ShieldCheck size={14} />
                        )}
                        {t("acuerdos.guardar-firmar")}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditando(null)}
                        disabled={ocupado}
                        className="text-xs font-medium text-sky-200/70 underline-offset-2 hover:underline disabled:opacity-50"
                      >
                        {t("boton.cancelar")}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    {puedeEditar && (
                      <button
                        type="button"
                        data-seccion-tour="editar-acuerdo"
                        onClick={() => abrirEdicion(acuerdo)}
                        className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
                      >
                        <PenLine size={14} />
                        {t("acuerdos.editar")}
                      </button>
                    )}
                    {puedeFirmar && (
                      <button
                        type="button"
                        data-seccion-tour="firma-agencia"
                        onClick={() => void handleFirmarAgencia(acuerdo.id)}
                        disabled={ocupado}
                        className="btn-lux inline-flex items-center gap-2 text-xs disabled:opacity-50"
                      >
                        {firmando === acuerdo.id ? (
                          <LoaderCircle size={14} className="animate-spin" />
                        ) : (
                          <ShieldCheck size={14} />
                        )}
                        {firmando === acuerdo.id ? t("acuerdos.firmando") : t("acuerdos.firmar")}
                      </button>
                    )}
                    {!puedeEditar && !puedeFirmar && (
                      <p className="text-xs text-slate-400">{t("acuerdos.solo-lectura")}</p>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

