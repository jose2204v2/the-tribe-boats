"use client";

import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CreditCard, Loader2, X } from "lucide-react";
import { formatearMoneda } from "@/app/client/[id]/formato";
import { useIdioma } from "./IdiomaProvider";

/**
 * 0068 · Diálogo propio para confirmar un cobro en el dashboard.
 *
 * Sustituye a `window.confirm` en el cobro de depósito (y del saldo pendiente)
 * de `/dashboard/reservations`: muestra el importe exacto con su moneda,
 * cierra con `Escape` o «Cancelar» y bloquea el botón «Confirmar cobro»
 * mientras la petición está en vuelo (`enviando`).
 *
 * Accesibilidad: `role="dialog"` + `aria-modal`, título y descripción
 * enlazados con `aria-labelledby` / `aria-describedby`, foco inicial en
 * «Cancelar» y `aria-busy` en el botón que confirma.
 */
export default function ModalConfirmarCobro({
  abierto,
  titulo,
  detalle,
  importe,
  moneda,
  enviando,
  textoConfirmar,
  onCancelar,
  onConfirmar,
  tourId,
}: {
  abierto: boolean;
  titulo: string;
  detalle: string;
  importe: number;
  /** Moneda de la reserva: EUR, USD o GBP (cualquier otro valor cae a EUR). */
  moneda: string;
  enviando: boolean;
  textoConfirmar: string;
  onCancelar: () => void;
  onConfirmar: () => void | Promise<void>;
  /** Anclaje opcional del tutorial de la sección (data-seccion-tour). */
  tourId?: string;
}) {
  const { t } = useIdioma();
  const botonCancelarRef = useRef<HTMLButtonElement>(null);
  // El callback vive en una ref para que el listener de teclado y el foco no
  // se reenganchen en cada render del padre (el padre lo recrea en cada pasada).
  const onCancelarRef = useRef(onCancelar);
  const monedaNormalizada = moneda === "USD" || moneda === "GBP" ? moneda : "EUR";

  useEffect(() => {
    onCancelarRef.current = onCancelar;
  }, [onCancelar]);

  // El foco arranca en «Cancelar» para que el teclado no dispare el cobro.
  useEffect(() => {
    if (!abierto) return;
    botonCancelarRef.current?.focus();
  }, [abierto]);

  // Escape cierra el diálogo (salvo mientras el cobro está en vuelo).
  useEffect(() => {
    if (!abierto) return;

    const alPulsarTecla = (evento: KeyboardEvent) => {
      if (evento.key !== "Escape" || enviando) return;
      evento.preventDefault();
      onCancelarRef.current();
    };

    window.addEventListener("keydown", alPulsarTecla);
    return () => window.removeEventListener("keydown", alPulsarTecla);
  }, [abierto, enviando]);

  return (
    <AnimatePresence>
      {abierto && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => {
            if (!enviando) onCancelar();
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-cobro-titulo"
            aria-describedby="modal-cobro-detalle"
            data-seccion-tour={tourId}
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            onClick={(evento) => evento.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-white/10 bg-[#0f172a]/95 shadow-2xl backdrop-blur-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-white/10 bg-white/5 p-5">
              <div>
                <h2 id="modal-cobro-titulo" className="text-lg font-bold tracking-tight text-white">
                  {titulo}
                </h2>
                <p id="modal-cobro-detalle" className="mt-1 text-sm text-slate-400">
                  {detalle}
                </p>
              </div>
              <button
                type="button"
                onClick={onCancelar}
                disabled={enviando}
                aria-label={t("cobro.cancelar")}
                className="text-slate-400 transition-colors hover:text-white disabled:opacity-40"
              >
                <X size={22} />
              </button>
            </div>

            <div className="p-5">
              <div className="rounded-xl border border-blue-500/20 bg-blue-500/10 p-4 text-center">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {t("cobro.importe")}
                </p>
                <p className="mt-1 text-3xl font-bold tracking-tight text-white">
                  {formatearMoneda(importe, monedaNormalizada)}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  {t("cobro.moneda")}: <span className="font-semibold text-slate-200">{monedaNormalizada}</span>
                </p>
              </div>

              <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  ref={botonCancelarRef}
                  type="button"
                  onClick={onCancelar}
                  disabled={enviando}
                  className="rounded-md border border-white/10 bg-white/5 px-4 py-2 text-sm font-medium text-slate-200 transition-colors hover:bg-white/10 disabled:opacity-40"
                >
                  {t("cobro.cancelar")}
                </button>
                <button
                  type="button"
                  onClick={() => void onConfirmar()}
                  disabled={enviando}
                  aria-busy={enviando}
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-blue-500 disabled:opacity-50"
                >
                  {enviando ? <Loader2 size={16} className="animate-spin" /> : <CreditCard size={16} />}
                  {enviando ? t("cobro.enviando") : textoConfirmar}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
