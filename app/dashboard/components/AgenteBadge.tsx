"use client";

import { Briefcase, Check, UserRound } from "lucide-react";
import { useIdioma } from "./IdiomaProvider";
import type { AgenteResuelto, OrigenAgente } from "@/utils/agente";

const ESTILOS: Record<OrigenAgente, string> = {
  notas: "border-amber-500/40 bg-amber-500/10 text-amber-600",
  agencia: "border-violet-500/40 bg-violet-500/10 text-violet-600",
  directo: "border-emerald-500/40 bg-emerald-500/10 text-emerald-600",
};

const ICONOS: Record<OrigenAgente, typeof UserRound> = {
  notas: UserRound,
  agencia: Briefcase,
  directo: Check,
};

/**
 * Pastilla del agente / responsable de un cliente, propuesta o reserva
 * (`utils/agente.ts`):
 *
 *  - ámbar → agente anotado en la reserva histórica (`agente: THEO · …`),
 *  - violeta → agencia colaboradora que trajo la operación,
 *  - esmeralda → cartera directa, sin agente externo.
 */
export default function AgenteBadge({
  agente,
  tourId,
}: {
  agente: AgenteResuelto;
  tourId?: string;
}) {
  const { t } = useIdioma();
  const Icono = ICONOS[agente.origen];
  const etiqueta =
    agente.origen === "directo" ? t("origen.directo") : agente.nombre ?? t("origen.agencia");
  const titulo =
    agente.origen === "notas"
      ? t("agente.titulo-notas")
      : agente.origen === "agencia"
        ? t("agente.titulo-agencia")
        : t("agente.titulo-directo");

  return (
    <span
      data-seccion-tour={tourId}
      title={titulo}
      className={`inline-flex max-w-[11rem] items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${ESTILOS[agente.origen]}`}
    >
      <Icono size={9} className="shrink-0" />
      <span className="truncate">{etiqueta}</span>
    </span>
  );
}
