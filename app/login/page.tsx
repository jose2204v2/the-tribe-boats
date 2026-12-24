"use client";

import { useState, useMemo } from "react";
import { createClient } from "@/utils/client";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast, Toaster } from "sonner";
import { motion } from "framer-motion";
import { Mail, Lock, ArrowRight, LoaderCircle, CheckCircle2, Ship, Compass } from "lucide-react";
import FooterLegal from "@/app/components/FooterLegal";

/**
 * Acceso a Boating Ibiza (v3 §0 y §1) con el sistema visual "Superyacht Charter":
 * tarjeta blanca sobre marfil, marca en azul marino y acentos turquesa/champán.
 * Branding de plataforma: IMA Club queda como agencia dentro de los datos.
 */
export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      toast.error("Credenciales incorrectas o cuenta no verificada.");
      setLoading(false);
      return;
    }

    if (data.session) {
      localStorage.setItem("charter_token", data.session.access_token);
      localStorage.setItem(
        "charter_usuario",
        JSON.stringify({
          id: data.user.id,
          email: data.user.email,
          rol: data.user.user_metadata?.role ?? "cliente",
          nombre: data.user.user_metadata?.first_name ?? "Usuario",
        })
      );

      toast.success("¡Bienvenido de nuevo!");
      router.push("/dashboard");
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-lux-mist">
      <Toaster theme="light" position="bottom-right" richColors />

      <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
        {/* ================= PANEL MARINO EDITORIAL ================= */}
        <aside className="hero-nautico relative isolate hidden overflow-hidden bg-lux-navy p-12 text-white lg:flex lg:flex-col lg:justify-between">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-40"
            style={{
              backgroundImage:
                "linear-gradient(rgba(14,165,233,0.22) 1px, transparent 1px), linear-gradient(90deg, rgba(14,165,233,0.22) 1px, transparent 1px)",
              backgroundSize: "52px 52px",
              maskImage: "radial-gradient(circle at 15% 10%, black 0%, transparent 70%)",
              WebkitMaskImage: "radial-gradient(circle at 15% 10%, black 0%, transparent 70%)",
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-24 top-1/4 h-80 w-80 rounded-full bg-lux-turquoise/30 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-32 -right-20 h-96 w-96 rounded-full bg-lux-champagne/25 blur-3xl"
          />
          <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-lux-champagne to-transparent" />

          <div className="relative z-10 flex flex-col gap-2">
            {/* Branding oficial 2026: wordmark blanco sobre el panel marino. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/tribe-logo-white.svg"
              alt="THE TRIBE"
              className="h-16 w-auto max-w-[190px] object-contain"
            />
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-lux-champagne-soft">
              THE TRIBE Superyacht Charter
            </p>
          </div>

          <div className="relative z-10 max-w-lg">
            <p className="lux-eyebrow text-lux-champagne-soft">Plataforma náutica de lujo</p>
            <h1 className="mt-5 font-display text-5xl font-semibold leading-[1.03] tracking-tight text-white">
              El charter de lujo,{" "}
              <span className="text-lux-champagne-soft">orquestado</span>.
            </h1>
            <div className="gold-line mt-5 w-28" />
            <p className="mt-5 text-sm leading-relaxed text-sky-100/80">
              Propuestas, pagos, operación y tripulación en una sola plataforma mediterránea.
              Multiempresa, con las reglas de cada armador y agencia.
            </p>

            <ul className="mt-8 space-y-3 text-sm text-sky-100/85">
              <li className="flex items-start gap-3">
                <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-lux-champagne-soft" />
                Propuestas con carrusel, pago único y pase de embarque QR.
              </li>
              <li className="flex items-start gap-3">
                <Ship size={17} className="mt-0.5 shrink-0 text-lux-champagne-soft" />
                Flota, tarifas, TBC y comisiones sin hojas de cálculo.
              </li>
              <li className="flex items-start gap-3">
                <Compass size={17} className="mt-0.5 shrink-0 text-lux-champagne-soft" />
                Operación diaria y vista capitán en el móvil.
              </li>
            </ul>
          </div>

          <p className="relative z-10 text-[11px] tracking-wide text-sky-100/55">
            © THE TRIBE · Ibiza, Islas Baleares
          </p>
        </aside>

        {/* ================= TARJETA DE ACCESO ================= */}
        <main className="relative flex items-center justify-center px-4 py-10 lg:px-10">
          <div className="pointer-events-none absolute -left-16 -top-24 h-72 w-72 rounded-full bg-lux-turquoise/12 blur-3xl float-slow" />
          <div className="pointer-events-none absolute -bottom-24 -right-16 h-80 w-80 rounded-full bg-lux-champagne/18 blur-3xl" />

          <motion.div
            initial={{ opacity: 0, y: 26, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="card-luxury relative w-full max-w-md overflow-hidden p-8 md:p-10"
          >
        <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-lux-turquoise via-lux-champagne to-transparent" />

        {/* Marca oficial THE TRIBE: wordmark soft black visible en la tarjeta
            en todos los tamaños; refuerza la marca junto al panel marino. */}
        <div className="mb-6 flex flex-col gap-1.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/tribe-logo-soft-black.svg"
            alt="THE TRIBE"
            className="h-12 w-auto max-w-[160px] object-contain"
          />
          <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-lux-champagne">
            THE TRIBE Superyacht Charter
          </p>
        </div>

        <div className="mb-8">
          <p className="lux-eyebrow">Bienvenido de nuevo</p>
          <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-lux-ink">
            Acceso a tu panel
          </h2>
          <div className="gold-line mt-3 w-20" />
          <p className="mt-3 text-sm text-slate-600">
            Entra con tu cuenta de empresa para gestionar el charter.
          </p>
        </div>

        <form onSubmit={handleLogin} className="space-y-5">
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Email
            </label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-900/10 bg-white py-3 pl-10 pr-4 text-sm text-lux-ink outline-none transition-all placeholder:text-slate-400 focus:border-lux-sea focus:ring-2 focus:ring-lux-turquoise/20"
                placeholder="tu@email.com"
                autoComplete="email"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Contraseña
            </label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-900/10 bg-white py-3 pl-10 pr-4 text-sm text-lux-ink outline-none transition-all placeholder:text-slate-400 focus:border-lux-sea focus:ring-2 focus:ring-lux-turquoise/20"
                placeholder="••••••••"
                autoComplete="current-password"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="group mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-lux-sea to-lux-turquoise py-3.5 font-semibold text-white shadow-[var(--shadow-glow-sea)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_22px_44px_-20px_rgba(2,132,199,0.85)] disabled:opacity-50"
          >
            {loading ? (
              <>
                <LoaderCircle size={18} className="animate-spin" /> Entrando...
              </>
            ) : (
              <>
                Iniciar sesión
                <ArrowRight size={18} className="transition-transform group-hover:translate-x-1" />
              </>
            )}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          ¿No tienes cuenta?{" "}
          <Link
            href="/register"
            className="font-semibold text-lux-sea transition-colors hover:text-lux-navy"
          >
            Regístrate aquí
          </Link>
        </p>
          </motion.div>
          <FooterLegal />
        </main>
      </div>
    </div>
  );
}
