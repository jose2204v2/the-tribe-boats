"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/utils/client";
import type { Database } from "@/utils/database.types";
import { useEffect, useMemo, useRef, useState } from "react";
import { Toaster } from "sonner";
import TutorialModal from "../TutorialModal";
import TutorialSeccionModal from "./TutorialSeccionModal";
import { IdiomaProvider, useIdioma } from "./IdiomaProvider";
import type { ClaveTraduccion } from "@/utils/i18n";
import { cambiarEmpresaActiva } from "@/app/actions/sesion";
import {
  RUTAS_AGENTE_SIMPLE,
  esAgenteSimple,
  esTripulacion,
  esMecanico,
  puedeVerMecanico,
  permisoActivo,
  puedeVerFinanzas,
  puedeVerCanales,
  puedeVerWhatsapp,
  tieneTipo,
  type ContextoSesion,
  type MembresiaEmpresa,
} from "@/utils/sesion";
import {
  LayoutDashboard, Target, Ship, Calendar, Users, FileText,
  CheckSquare, Gift, Settings, Bell, LogOut, Menu, X, Tags,
  ClipboardCheck, Sailboat, CircleDollarSign, Handshake, UserCog, ChevronDown,
  ChevronRight, ShieldCheck, Compass, Wallet, MessageCircle, CalendarSync, Wrench,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

/**
 * Shell del dashboard (v3 §3.1–§3.3) con el sistema visual "Superyacht Charter".
 *
 * Sidebar azul marino abisal con acentos turquesa Ibiza y oro champán; área de
 * contenido en marfil/blanco con tarjetas elevadas y micro-animaciones suaves.
 * Selector de empresa activa + menú dinámico por `tipos[]`, `puesto` y `permisos`.
 */

type Notification = Database["public"]["Tables"]["notificaciones"]["Row"];

type NavItem = { key: string; name: string; path: string; icon: LucideIcon };

const NAV: NavItem[] = [
  { key: "inicio", name: "Inicio", path: "/dashboard", icon: LayoutDashboard },
  // 0048: el Calendario pasa a la 2ª posición del menú (doble vista Por barco /
  // Por día) por ser la pantalla de operación diaria de cualquier cuenta.
  { key: "calendar", name: "Calendario", path: "/dashboard/calendar", icon: Calendar },
  // Bloque CRM primero (0047): leads y clientes se sitúan por delante del menú
  // de armador (flota, tarifas, trabajadores) en todas las cuentas.
  { key: "leads", name: "Leads (CRM)", path: "/dashboard/leads", icon: Target },
  { key: "clients", name: "Clientes", path: "/dashboard/clients", icon: Users },
  { key: "proposals", name: "Propuestas", path: "/dashboard/proposals", icon: FileText },
  { key: "boats", name: "Flota", path: "/dashboard/boats", icon: Ship },
  { key: "rates", name: "Tarifas y temporadas", path: "/dashboard/rates", icon: Tags },
  { key: "reservations", name: "Reservas", path: "/dashboard/reservations", icon: CheckSquare },
  { key: "productos", name: "Productos propios", path: "/dashboard/productos", icon: Gift },
  { key: "acuerdos", name: "Acuerdos con agencias", path: "/dashboard/acuerdos", icon: Handshake },
  { key: "operacion", name: "Operación diaria", path: "/dashboard/operacion", icon: ClipboardCheck },
  { key: "trabajadores", name: "Trabajadores", path: "/dashboard/trabajadores", icon: UserCog },
  { key: "capitan", name: "Vista Capitán", path: "/dashboard/capitan", icon: Sailboat },
  { key: "mecanico", name: "Vista Mecánico", path: "/dashboard/mecanico", icon: Wrench },
  { key: "comisiones", name: "Comisiones", path: "/dashboard/comisiones", icon: CircleDollarSign },
  { key: "finanzas", name: "Finanzas", path: "/dashboard/finanzas", icon: Wallet },
  { key: "whatsapp", name: "Bandeja WhatsApp", path: "/dashboard/whatsapp", icon: MessageCircle },
  { key: "canales", name: "Canales externos", path: "/dashboard/canales", icon: CalendarSync },
  { key: "extras", name: "Mis extras y servicios", path: "/dashboard/extras", icon: Gift },
  { key: "config", name: "Configuración", path: "/dashboard/config", icon: Settings },
];

/** Menú permitido según tipo de empresa, puesto y permisos (v3 §3.3). */
function menuParaContexto(contexto: ContextoSesion): NavItem[] {
  const activa: MembresiaEmpresa | null = contexto.empresaActiva;

  // Administración de plataforma: acceso completo + panel sin-SQL (Fase 4).
  if (contexto.esAdminPlataforma) {
    return [
      ...NAV,
      { key: "admin", name: "Administración", path: "/dashboard/admin", icon: ShieldCheck },
    ];
  }

  if (!activa) return NAV.filter((item) => ["inicio", "config"].includes(item.key));

  // Capitán / tripulación: solo su vista (nada de precios, comisiones ni menú financiero).
  if (esTripulacion(activa.puesto)) return NAV.filter((item) => item.key === "capitan");

  // Brief v1.0 §D: el mecánico solo ve su vista (flota + historial mecánico).
  if (esMecanico(activa.puesto) || contexto.rol === "mecanico") {
    return NAV.filter((item) => item.key === "mecanico");
  }

  // THE TRIBE: agente externo ('simple') = menú esencial compartido con el
  // guard de rutas (Inicio, Leads, Propuestas, Clientes, Reservas, Config).
  if (esAgenteSimple(activa)) {
    return NAV.filter((item) => RUTAS_AGENTE_SIMPLE.includes(item.path as (typeof RUTAS_AGENTE_SIMPLE)[number]));
  }

  const claves = new Set<string>(["inicio"]);

  if (tieneTipo(activa, "agencia")) {
    // 0047: la agencia ve también «Acuerdos con agencias» (condiciones y firma
    // de sus acuerdos) y «Calendario» (disponibilidad en modo consulta de los
    // barcos con acuerdo vigente).
    [
      "leads",
      "proposals",
      "clients",
      "reservations",
      "productos",
      "comisiones",
      "acuerdos",
      "calendar",
    ].forEach((k) => claves.add(k));
  }
  if (tieneTipo(activa, "armador")) {
    // 0049: el armador entra también a Clientes, Propuestas y Reservas con la
    // visión global de su flota (incluye lo creado por agencias colaboradoras,
    // con la pastilla de origen). La RLS filtra por barcos de su flota.
    [
      "boats",
      "rates",
      "calendar",
      "acuerdos",
      "operacion",
      "trabajadores",
      "comisiones",
      "clients",
      "proposals",
      "reservations",
    ].forEach((k) => claves.add(k));
    // THE TRIBE Bloque C: Finanzas solo para Marc (armador) y el admin; el
    // guard de ruta ya lo cierra por URL, aquí también se oculta del menú.
    if (puedeVerFinanzas(contexto)) claves.add("finanzas");
  }
  // THE TRIBE Bloque E: Bandeja WhatsApp solo Joel VIP/Marc/admin y Centro de
  // Canales para Marc/admin y agencias VIP (widget white-label); el guard de
  // ruta ya lo cierra por URL y aquí también se ocultan del menú. (El admin de
  // plataforma ve todo vía NAV.)
  if (puedeVerWhatsapp(contexto)) claves.add("whatsapp");
  if (puedeVerCanales(contexto)) claves.add("canales");
  if (puedeVerMecanico(contexto)) claves.add("mecanico");
  if (tieneTipo(activa, "proveedor_servicios")) {
    ["extras", "operacion"].forEach((k) => claves.add(k));
  }

  if (!permisoActivo(activa, "ver_comisiones")) claves.delete("comisiones");
  if (!permisoActivo(activa, "crear_productos")) claves.delete("productos");
  if (!permisoActivo(activa, "asignar_trabajadores")) claves.delete("trabajadores");

  claves.add("config");

  return NAV.filter((item) => claves.has(item.key));
}

/** Clave i18n por `key` de navegación. */
const CLAVE_NAV: Record<string, ClaveTraduccion> = {
  inicio: "nav.inicio",
  leads: "nav.leads",
  proposals: "nav.propuestas",
  clients: "nav.clientes",
  boats: "nav.flota",
  rates: "nav.tarifas",
  calendar: "nav.calendario",
  reservations: "nav.reservas",
  productos: "nav.productos",
  acuerdos: "nav.acuerdos",
  operacion: "nav.operacion",
  trabajadores: "nav.trabajadores",
  capitan: "nav.capitan",
  comisiones: "nav.comisiones",
  finanzas: "nav.finanzas",
  whatsapp: "nav.whatsapp",
  canales: "nav.canales",
  extras: "nav.extras",
  config: "nav.configuracion",
  admin: "nav.administracion",
};

/** Etiqueta legible del tipo de cuenta. */
function etiquetaTipos(
  membresia: MembresiaEmpresa | null,
  tt: (textoEs: string) => string,
): string {
  if (!membresia) return tt("Sin empresa activa");
  const etiquetas: Record<string, string> = {
    agencia: "Agencia",
    armador: "Armador",
    proveedor_servicios: "Proveedor",
  };
  return (
    membresia.tipos.map((tipo) => tt(etiquetas[tipo] ?? tipo)).join(" · ") || tt("Empresa")
  );
}

export default function DashboardShell(props: {
  contexto: ContextoSesion;
  children: React.ReactNode;
  /** Variables CSS del tema por empresa (Fase 10); ausente = tema por defecto. */
  variablesTema?: Record<string, string>;
  /** 0049 · Logo propio de la agencia `vip` (white-label); `null` = ancla estática. */
  marcaLogoUrl?: string | null;
}) {
  return (
    <IdiomaProvider inicial={props.contexto.idioma}>
      <DashboardShellInterno {...props} />
    </IdiomaProvider>
  );
}

function DashboardShellInterno({
  contexto,
  children,
  variablesTema,
  marcaLogoUrl,
}: {
  contexto: ContextoSesion;
  children: React.ReactNode;
  variablesTema?: Record<string, string>;
  marcaLogoUrl?: string | null;
}) {
  const { t, tTexto } = useIdioma();
  const pathname = usePathname();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [cambiandoEmpresa, setCambiandoEmpresa] = useState(false);
  // Si el logo VIP no carga se cae al ancla estática: nunca deja un hueco.
  const [marcaLogoRoto, setMarcaLogoRoto] = useState(false);
  // Contador que abre la guía interactiva desde la cabecera en cualquier momento.
  const [solicitudTour, setSolicitudTour] = useState(0);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const navItems = useMemo(() => menuParaContexto(contexto), [contexto]);
  const empresaActiva = contexto.empresaActiva;

  /** Sección activa para el breadcrumb de la cabecera (Fase 6). */
  const seccionActual = useMemo(() => {
    return (
      NAV.find(
        (item) =>
          pathname === item.path ||
          (item.path !== "/dashboard" && pathname.startsWith(`${item.path}/`))
      ) ?? null
    );
  }, [pathname]);

  useEffect(() => {
    const fetchNotifications = async () => {
      const { data } = await supabase
        .from("notificaciones")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(20);
      if (data) setNotifications(data);
    };

    fetchNotifications();

    const channel = supabase
      .channel("notificaciones-realtime")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notificaciones" },
        (payload) => {
          setNotifications((prev) => [payload.new as Notification, ...prev]);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowNotifications(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.push("/login");
  };

  const markAllAsRead = async () => {
    const unreadIds = notifications.filter((n) => !n.is_read).map((n) => n.id);
    if (unreadIds.length === 0) return;

    await supabase.from("notificaciones").update({ is_read: true }).in("id", unreadIds);
    setNotifications(notifications.map((n) => ({ ...n, is_read: true })));
  };

  const handleCambiarEmpresa = async (empresaId: string) => {
    if (!empresaId || empresaId === contexto.empresaActivaId) return;
    setCambiandoEmpresa(true);
    const resultado = await cambiarEmpresaActiva(empresaId);
    setCambiandoEmpresa(false);

    if (!resultado.ok) return;
    router.push("/dashboard");
    router.refresh();
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <div
      className="flex h-screen overflow-hidden bg-lux-mist text-lux-ink print:block print:h-auto print:overflow-visible print:bg-white"
      data-lux-tema={variablesTema?.["--lux-tema-estilo"]}
      style={variablesTema as React.CSSProperties | undefined}
    >
      <Toaster theme="light" position="bottom-right" richColors />

      {/* Fondo del menú móvil */}
      <AnimatePresence>
        {isSidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 bg-lux-navy/45 backdrop-blur-sm md:hidden"
            onClick={() => setIsSidebarOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* SIDEBAR DE MARCA */}
      <aside
        className={`sidebar-lux fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col border-r border-white/10 text-white shadow-[0_34px_70px_-46px_rgba(7,26,47,0.9)] transition-transform duration-300 ease-out md:static md:translate-x-0 print:hidden ${
          isSidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-start justify-between gap-2 border-b border-white/10 p-5">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            {marcaLogoUrl && !marcaLogoRoto ? (
              <div className="flex items-center gap-3">
                {/* 0049 · White-label VIP: solo la agencia `vip` pinta su logo. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={marcaLogoUrl}
                  alt={empresaActiva?.empresaNombre ?? "THE TRIBE"}
                  onError={() => setMarcaLogoRoto(true)}
                  className="h-10 w-auto max-w-[160px] shrink-0 rounded-lg object-contain"
                />
                <h1 className="min-w-0 truncate font-display text-lg font-semibold leading-tight tracking-tight text-white">
                  THE TRIBE
                </h1>
              </div>
            ) : (
              // Branding oficial 2026: wordmark blanco de THE TRIBE (también es
              // el fallback si el logo VIP no carga: nunca deja un hueco).
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src="/brand/tribe-logo-white.svg"
                alt="THE TRIBE"
                className="h-12 w-auto max-w-[170px] object-contain"
              />
            )}
            <div className="min-w-0">
              <div className="gold-line w-16" />
              <p className="mt-1.5 truncate text-[10px] font-semibold uppercase tracking-[0.18em] text-lux-champagne-soft">
                {empresaActiva?.empresaNombre ??
                  t(contexto.esAdminPlataforma ? "sidebar.admin-plataforma" : "sidebar.sin-empresa")}
              </p>
            </div>
          </div>
          <button
            onClick={() => setIsSidebarOpen(false)}
            className="text-white/70 transition-colors hover:text-white md:hidden"
            aria-label={t("sidebar.cerrar-menu")}
          >
            <X size={22} />
          </button>
        </div>

        {/* Selector de empresa activa */}
        <div className="px-3 pt-3" data-tour="empresa">
          <label className="text-[10px] font-semibold uppercase tracking-[0.18em] text-sky-200/60">
            {t("sidebar.empresa-activa")}
          </label>
          <div className="relative mt-1.5">
            <select
              value={contexto.empresaActivaId ?? ""}
              onChange={(e) => void handleCambiarEmpresa(e.target.value)}
              disabled={cambiandoEmpresa || contexto.membresias.length <= 1}
              aria-label={t("sidebar.empresa-activa")}
              className="w-full appearance-none rounded-xl border border-white/15 bg-white/10 px-3 py-2 pr-8 text-sm text-white outline-none transition-colors hover:border-lux-turquoise/50 focus:border-lux-turquoise disabled:cursor-not-allowed disabled:opacity-80 [&>option]:bg-white [&>option]:text-slate-900"
            >
              {contexto.membresias.length === 0 && <option value="">{t("sidebar.sin-membresias")}</option>}
              {contexto.membresias.map((m) => (
                <option key={m.empresaId} value={m.empresaId}>
                  {m.empresaNombre}
                </option>
              ))}
            </select>
            <ChevronDown
              size={14}
              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-sky-200/70"
            />
          </div>
          <p className="mt-1.5 text-[10px] font-semibold uppercase tracking-wider text-lux-champagne-soft/90">
            {etiquetaTipos(empresaActiva, tTexto)}
            {empresaActiva?.puesto ? ` · ${empresaActiva.puesto}` : ""}
          </p>
        </div>

        <nav
          data-tour="nav"
          className="custom-scrollbar-dark mt-4 flex-1 space-y-1 overflow-y-auto px-3 pb-4"
        >
          {navItems.map((item, index) => {
            const isActive = pathname === item.path;
            const Icon = item.icon;
            return (
              <Link
                key={item.path}
                href={item.path}
                onClick={() => setIsSidebarOpen(false)}
                data-tour={`nav-${item.key}`}
                style={{ animationDelay: `${index * 28}ms` }}
                className={`fade-in-up group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors duration-200 ${
                  isActive
                    ? "font-semibold text-white"
                    : "font-medium text-sky-100/70 hover:bg-white/6 hover:text-white"
                }`}
              >
                {/* Píldora activa que se desliza entre opciones (Fase 6) */}
                {isActive && (
                  <motion.span
                    layoutId="sidebar-active-pill"
                    transition={{ type: "spring", stiffness: 420, damping: 38, mass: 0.9 }}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-xl bg-white/12 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
                  />
                )}
                {isActive && (
                  <motion.span
                    layoutId="sidebar-active-edge"
                    transition={{ type: "spring", stiffness: 420, damping: 38, mass: 0.9 }}
                    aria-hidden="true"
                    className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-gradient-to-b from-lux-turquoise to-lux-champagne"
                  />
                )}
                <Icon
                  size={18}
                  className={`relative transition-colors ${
                    isActive ? "text-lux-turquoise" : "text-sky-200/60 group-hover:text-lux-aqua"
                  }`}
                />
                <span className="relative truncate">{t(CLAVE_NAV[item.key] ?? "nav.inicio")}</span>
              </Link>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-white/10 p-4">
          <p className="truncate px-1 text-[11px] text-sky-100/60">{contexto.nombre}</p>
          <button
            onClick={handleLogout}
            data-tour="cerrar-sesion"
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 font-medium text-sky-100/70 transition-colors hover:bg-rose-500/15 hover:text-white"
          >
            <LogOut size={18} />
            <span className="text-sm">{t("sidebar.cerrar-sesion")}</span>
          </button>
        </div>
      </aside>

      {/* CONTENIDO PRINCIPAL */}
      <main className="relative flex w-full min-w-0 flex-1 flex-col overflow-x-clip overflow-y-visible print:overflow-visible">
        <header className="glass-lux relative z-40 flex h-16 shrink-0 flex-wrap items-center justify-between gap-x-3 border-b border-slate-900/8 px-4 md:px-8 print:hidden">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              onClick={() => setIsSidebarOpen(true)}
              data-tour="menu-movil"
              className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-900/5 hover:text-lux-ink md:hidden"
              aria-label={t("sidebar.abrir-menu")}
            >
              <Menu size={22} />
            </button>
            {/* Marca oficial también en la cabecera: white-label VIP si la agencia
                tiene logo propio (misma regla que el lateral) y THE TRIBE si no. */}
            {marcaLogoUrl && !marcaLogoRoto ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={marcaLogoUrl}
                alt={empresaActiva?.empresaNombre ?? "THE TRIBE"}
                onError={() => setMarcaLogoRoto(true)}
                className="h-7 w-auto max-w-[96px] shrink-0 rounded-md object-contain md:h-8 md:max-w-[120px]"
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src="/brand/tribe-logo-soft-black.svg"
                alt="THE TRIBE"
                className="h-7 w-auto max-w-[96px] shrink-0 object-contain md:h-8 md:max-w-[120px]"
              />
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate font-display text-base font-semibold tracking-tight text-lux-ink md:text-lg">
                  {empresaActiva?.empresaNombre ?? t("header.panel-control")}
                </h2>
                <span className="hidden shrink-0 rounded-full border border-lux-champagne/30 bg-lux-champagne/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em] text-lux-champagne sm:inline-flex">
                  {etiquetaTipos(empresaActiva, tTexto)}
                </span>
              </div>
              {/* Breadcrumb dinámico (Fase 6) */}
              <nav
                aria-label={t("header.ruta-navegacion")}
                className="mt-0.5 flex items-center gap-1.5 truncate text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400"
              >
                <Link
                  href="/dashboard"
                  className="transition-colors hover:text-lux-sea"
                  aria-current={!seccionActual || seccionActual.path === "/dashboard" ? "page" : undefined}
                >
                  {t("header.inicio")}
                </Link>
                {seccionActual && seccionActual.path !== "/dashboard" ? (
                  <>
                    <ChevronRight size={10} className="shrink-0 text-slate-300" />
                    <span className="truncate text-lux-champagne" aria-current="page">
                      {t(CLAVE_NAV[seccionActual.key] ?? "nav.inicio")}
                    </span>
                  </>
                ) : null}
              </nav>
            </div>
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-2 md:gap-3">
            {/* Guía interactiva: acceso directo permanente (Fase 5 fix) */}
            <button
              type="button"
              onClick={() => setSolicitudTour((previo) => previo + 1)}
              data-tour="ayuda-cabecera"
              aria-label={t("header.abrir-guia")}
              title={t("header.guia-interactiva")}
              className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-lux-champagne/45 bg-white px-2.5 py-1.5 text-xs font-semibold text-lux-champagne transition-colors hover:border-lux-champagne hover:bg-lux-champagne/10 hover:text-lux-navy md:px-3"
            >
              <Compass size={16} />
              <span className="hidden sm:inline">{t("header.guia-interactiva")}</span>
            </button>

            <div className="relative" ref={dropdownRef}>
              <button
                onClick={() => setShowNotifications(!showNotifications)}
                data-tour="notificaciones"
                className="relative rounded-full p-2 text-slate-500 transition-colors hover:bg-slate-900/5 hover:text-lux-ink"
                aria-label={t("header.notificaciones")}
              >
                <Bell size={19} />
                {unreadCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 inline-flex items-center justify-center rounded-full border-2 border-white bg-lux-sea px-1.5 py-0.5 text-[10px] font-bold leading-none text-white shadow-[0_6px_14px_-6px_rgba(2,132,199,0.9)]">
                    {unreadCount}
                  </span>
                )}
              </button>

              <AnimatePresence>
                {showNotifications && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.97 }}
                    transition={{ duration: 0.16 }}
                    className="surface absolute right-0 mt-2 w-[calc(100vw-2rem)] overflow-hidden p-0 shadow-2xl sm:w-80"
                  >
                    <div className="flex items-center justify-between border-b border-slate-900/8 px-3 py-2.5">
                      <h3 className="text-sm font-semibold text-lux-ink">{t("header.notificaciones")}</h3>
                      {unreadCount > 0 && (
                        <button
                          onClick={markAllAsRead}
                          className="text-xs font-medium text-lux-sea transition-colors hover:text-lux-navy"
                        >
                          {t("header.marcar-leidas")}
                        </button>
                      )}
                    </div>
                    <div className="custom-scrollbar max-h-80 overflow-y-auto">
                      {notifications.length === 0 ? (
                        <p className="p-6 text-center text-sm text-slate-500">
                          {t("header.sin-notificaciones")}
                        </p>
                      ) : (
                        notifications.map((n) => (
                          <div
                            key={n.id}
                            className={`border-b border-slate-900/6 px-3 py-2.5 text-sm transition-colors ${
                              !n.is_read
                                ? "bg-lux-turquoise/5 hover:bg-lux-turquoise/10"
                                : "opacity-80 hover:bg-slate-50"
                            }`}
                          >
                            <p className="leading-snug text-slate-700">{n.content}</p>
                            <p className="mt-1 text-[10px] font-medium text-slate-500">
                              {n.created_at && new Date(n.created_at).toLocaleString()}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div
              data-tour="perfil"
              title={contexto.nombre}
              className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-tr from-lux-navy to-lux-sea text-sm font-bold uppercase text-white shadow-[0_10px_22px_-12px_rgba(7,26,47,0.9)] ring-2 ring-white"
            >
              {contexto.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={contexto.avatarUrl}
                  alt={contexto.nombre}
                  className="h-full w-full object-cover ring-1 ring-lux-champagne/70"
                />
              ) : (
                contexto.nombre.trim().charAt(0) || "U"
              )}
            </div>
          </div>
        </header>

        {/* `.lux-legacy` activa el puente de tema para las pantallas internas.
            La transición de entrada la aporta `app/dashboard/template.tsx`
            (`PageTransition`), así que aquí no se duplica la animación. */}
        <div
          data-tour="contenido"
          className="lux-legacy custom-scrollbar relative min-w-0 flex-1 overflow-x-clip overflow-y-auto p-4 md:p-8 print:overflow-visible print:p-0"
        >
          {children}
        </div>
      </main>

      <TutorialModal contexto={contexto} solicitudApertura={solicitudTour} />
      <TutorialSeccionModal />
    </div>
  );
}
