'use client';

import { useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Anchor,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  FileText,
} from 'lucide-react';
import PagoUnico from './PagoUnico';
import FirmaContrato from './FirmaContrato';
import CarruselBarcoLujo from './CarruselBarcoLujo';
import { formatearFecha, formatearHora, formatearMoneda } from './formato';
import type {
  PortalAsesor,
  PortalContrato,
  PortalDiseno,
  PortalExperiencia,
  PortalGaleria,
  PortalIncluido,
  PortalLinea,
  PortalPropuesta,
  PortalReserva,
  PortalTbc,
} from './types';
import { claseSuperficieTarjeta } from '@/utils/captacion-visual';
import FooterLegal from '@/app/components/FooterLegal';

/** Diseño de plataforma cuando la agencia no personaliza la propuesta. */
const DISENO_PLATAFORMA: PortalDiseno = {
  aplicar: false,
  colorPrimario: '#0284C7',
  colorAcento: '#C59B27',
  estiloTarjeta: 'cristal',
  imagenCabecera: null,
  mensajeCabecera: 'Tu propuesta de charter exclusivo',
  cabeceraEsVideo: false,
};

/**
 * Portal público del cliente (v3 §5.2 y §6.2) con el sistema visual
 * "Superyacht Charter": superficie marfil, tarjeta blanca, marca en azul marino
 * y acentos turquesa/champán. El texto se mantiene en tinta oscura para
 * garantizar contraste AA sobre fondo claro.
 */
export default function PortalCliente({
  propuesta,
  lineas,
  pagoInicial,
  saldoBarco,
  tbc,
  reserva,
  publishableKey,
  checkinUrl,
  contrato,
  galeria = [],
  experiencias = [],
  asesor = null,
  fichaPdfUrl = null,
  whatsappUrl = null,
  incluidos = [],
  diseno,
}: {
  propuesta: PortalPropuesta;
  lineas: PortalLinea[];
  pagoInicial: number;
  saldoBarco: number;
  tbc: PortalTbc;
  reserva: PortalReserva;
  publishableKey: string | null;
  checkinUrl: string | null;
  /** Contrato a nombre del capitán (Bloque D): gate del QR de embarque. */
  contrato: PortalContrato;
  galeria?: PortalGaleria;
  experiencias?: PortalExperiencia[];
  asesor?: PortalAsesor;
  fichaPdfUrl?: string | null;
  whatsappUrl?: string | null;
  /** Incluidos de serie del barco (0036): gratuitos, siempre a bordo. */
  incluidos?: PortalIncluido[];
  diseno?: PortalDiseno;
}) {
  const router = useRouter();
  const [pagoAbierto, setPagoAbierto] = useState(false);

  // 0053: todos los importes del portal se formatean con la moneda de la propuesta.
  const formatearImporte = (importe: number) => formatearMoneda(importe, propuesta.moneda);

  // Ampliación Fase 9: diseño visual de la agencia creadora (paleta, estilo de
  // tarjeta, imagen de cabecera y mensaje editorial). Sin diseño aplicado se
  // conserva exactamente el aspecto de plataforma anterior.
  const disenoEfectivo = diseno ?? DISENO_PLATAFORMA;
  const aplicarDiseno = disenoEfectivo.aplicar;
  const colorPrimario = disenoEfectivo.colorPrimario;
  const colorAcento = disenoEfectivo.colorAcento;
  const claseTarjeta = claseSuperficieTarjeta(disenoEfectivo.estiloTarjeta);
  const fondoGradiente = aplicarDiseno
    ? `linear-gradient(135deg, ${colorPrimario}, ${colorAcento})`
    : undefined;
  const fondoBarra = aplicarDiseno
    ? `linear-gradient(90deg, ${colorPrimario}, ${colorAcento})`
    : undefined;
  // Instante actual solo en el navegador (en el servidor vale `null`): así el
  // HTML inicial y el primer render del cliente coinciden y el reloj nunca se
  // lee durante el render. Al hidratar, React pasa de `null` al valor real.
  const ahoraMs = useSyncExternalStore(
    () => () => {},
    () => Date.now(),
    () => null
  );

  const confirmada = Boolean(
    reserva?.estado && ['confirmada', 'en_curso', 'completada', 'pagada'].includes(reserva.estado)
  );

  // Reserva heredada del flujo anterior (se aceptaba antes de cobrar): el cliente
  // puede terminar el pago sin perder lo que ya se le mostró.
  const pagoPendienteHeredado = reserva?.estado === 'pendiente_pago';

  const qrBoarding = checkinUrl
    ? `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(checkinUrl)}`
    : null;

  // La comparación con el reloj solo usa el valor del navegador (`ahoraMs`);
  // antes de hidratar se asume vigente, igual que antes.
  const expiraElMs = tbc?.expiraEl ? new Date(tbc.expiraEl).getTime() : null;
  const tbcVigente =
    tbc?.estado === 'tbc' &&
    (ahoraMs !== null ? expiraElMs !== null && expiraElMs > ahoraMs : true);

  // v3 §5.1–§5.2: el cliente puede pagar mientras el TBC siga vigente y la
  // propuesta no esté confirmada. Pagar NO acepta la propuesta: la reserva se
  // crea (ya confirmada) solo cuando Stripe ha cobrado todos los cargos.
  const puedePagar =
    !confirmada &&
    !['rechazada', 'expirada'].includes(propuesta.estado) &&
    (tbcVigente || pagoPendienteHeredado);

  return (
    <div className="relative min-h-screen overflow-hidden text-lux-ink">
      {/* Imagen de cabecera/ambiente de la agencia (ampliación Fase 9) */}
      {aplicarDiseno && disenoEfectivo.imagenCabecera ? (
        <>
          {disenoEfectivo.cabeceraEsVideo ? (
            <video
              src={disenoEfectivo.imagenCabecera}
              autoPlay
              muted
              loop
              playsInline
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20"
            />
          ) : (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={disenoEfectivo.imagenCabecera}
                alt=""
                className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20"
                aria-hidden="true"
              />
            </>
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/30 via-transparent to-lux-ivory/60" aria-hidden="true" />
        </>
      ) : null}

      {/* Orbes mediterráneos suaves */}
      <div
        className={`pointer-events-none absolute -left-24 top-[-6rem] h-72 w-72 rounded-full blur-3xl ${aplicarDiseno ? '' : 'bg-lux-turquoise/12'}`}
        style={aplicarDiseno ? { backgroundColor: colorPrimario, opacity: 0.14 } : undefined}
      />
      <div
        className={`pointer-events-none absolute -right-20 top-40 h-80 w-80 rounded-full blur-3xl ${aplicarDiseno ? '' : 'bg-lux-champagne/15'}`}
        style={aplicarDiseno ? { backgroundColor: colorAcento, opacity: 0.16 } : undefined}
      />

      <div className="relative z-10 mx-auto w-full max-w-3xl space-y-6 px-4 py-10 md:py-14">
        <header className="mb-2 text-center md:mb-6">
          <div
            className={`mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl text-white shadow-[0_16px_32px_-18px_rgba(7,26,47,0.9)] ring-1 ring-white/40 ${aplicarDiseno ? '' : 'bg-gradient-to-br from-lux-navy to-lux-sea'}`}
            style={{ background: fondoGradiente }}
          >
            <Anchor size={26} />
          </div>
          <p className="lux-eyebrow" style={{ color: aplicarDiseno ? colorAcento : undefined }}>
            THE TRIBE
          </p>
          <h1
            className="mt-2 font-display text-4xl font-semibold tracking-tight text-lux-ink md:text-5xl"
            style={{ color: aplicarDiseno ? colorPrimario : undefined }}
          >
            {propuesta.agenciaNombre}
          </h1>
          <div
            className="gold-line mx-auto mt-4 w-28"
            style={{ backgroundColor: aplicarDiseno ? colorAcento : undefined }}
          />
          <p className="mt-3 text-sm text-slate-600 md:text-base">{disenoEfectivo.mensajeCabecera}</p>
        </header>

        {/* Superyacht Concierge: asesor real que firma la propuesta (Fase 5) */}
        {asesor ? (
          <div className={`${claseTarjeta} flex items-center gap-4 p-4 md:p-5`}>
            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-full border-[3px] border-lux-champagne/70 bg-lux-ivory shadow-[var(--shadow-card)] ring-4 ring-white">
              {asesor.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={asesor.avatarUrl}
                  alt={`Foto de ${asesor.nombre}`}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-lux-navy to-lux-sea font-display text-2xl font-semibold text-white">
                  {asesor.nombre.trim().charAt(0).toUpperCase() || "A"}
                </span>
              )}
            </div>
            <div className="min-w-0">
              <p className="lux-eyebrow text-lux-champagne">Superyacht Concierge</p>
              <p className="mt-1 text-sm leading-relaxed text-slate-700 md:text-base">
                Propuesta diseñada especialmente para ti por nuestro asesor{" "}
                <span className="font-display text-base font-semibold text-lux-navy md:text-lg">
                  {asesor.nombre}
                </span>
                .
              </p>
            </div>
          </div>
        ) : null}

        {/* Carrusel automático del barco + experiencias a bordo (Fase 5) */}
        {galeria.length > 0 || experiencias.length > 0 ? (
          <CarruselBarcoLujo
            nombreBarco={propuesta.barcoNombre}
            fotos={galeria}
            experiencias={experiencias}
          />
        ) : null}

        <section
          className={`${claseTarjeta} relative overflow-hidden p-6 md:p-8`}
          style={
            aplicarDiseno && disenoEfectivo.estiloTarjeta === 'editorial'
              ? { borderTopColor: colorAcento }
              : undefined
          }
        >
          <div
            className={`absolute inset-x-0 top-0 h-[2px] ${aplicarDiseno ? '' : 'bg-gradient-to-r from-lux-turquoise via-lux-champagne to-transparent'}`}
            style={{ background: fondoBarra }}
          />

          <div className="mb-8 flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
            <div>
              <p
                className="lux-eyebrow mb-1 text-slate-500"
                style={{ color: aplicarDiseno ? colorAcento : undefined }}
              >
                Embarcación
              </p>
              <h2 className="font-display text-3xl font-semibold tracking-tight text-lux-ink md:text-4xl">
                {propuesta.barcoNombre}
              </h2>
              {propuesta.barcoCapacidad ? (
                <p className="mt-1 text-sm text-slate-500">
                  Hasta {propuesta.barcoCapacidad} personas
                </p>
              ) : null}
            </div>
            <div className="w-full rounded-2xl border border-lux-champagne/30 bg-lux-champagne/5 p-4 text-left sm:w-auto sm:text-right">
              <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.16em] text-lux-champagne">
                Total hoy
              </p>
              <p
                className="font-display text-3xl font-semibold tracking-tight text-lux-navy md:text-4xl"
                style={{ color: aplicarDiseno ? colorPrimario : undefined }}
              >
                {formatearImporte(pagoInicial)}
              </p>
            </div>
          </div>

          <div className="mb-6 grid grid-cols-2 gap-4 rounded-2xl border border-slate-900/8 bg-slate-50 p-5">
            <div>
              <p className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <Calendar size={12} /> Fecha
              </p>
              <p className="font-medium text-slate-800">{formatearFecha(propuesta.fecha)}</p>
            </div>
            <div>
              <p className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <Clock size={12} /> Horario
              </p>
              <p className="font-medium text-slate-800">{propuesta.claveFranja}</p>
            </div>
          </div>

          {tbc ? (
            <div className="mb-6 text-xs font-semibold">
              {tbcVigente ? (
                <span className="inline-flex items-center gap-1 text-amber-700">
                  <Clock size={12} />{' '}
                  {tbc.expiraEl
                    ? `Franja retenida para ti hasta las ${formatearHora(tbc.expiraEl)}`
                    : 'Franja retenida para ti'}
                </span>
              ) : tbc.estado === 'reservado' ? (
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <CheckCircle2 size={12} /> Franja reservada
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-amber-700">
                  <Clock size={12} /> La retención de la franja ha caducado
                </span>
              )}
            </div>
          ) : null}

          <div className="mb-6 space-y-2">
            {lineas.map((linea, index) => (
              <div
                key={`${linea.tipo}-${index}`}
                className="flex items-start justify-between gap-4 rounded-xl border border-slate-900/8 bg-white p-4"
              >
                <div>
                  <p className="font-medium text-slate-800">{linea.concepto}</p>
                  <p className="text-xs text-slate-500">Pagado a {linea.destinatario}</p>
                </div>
                <p className="whitespace-nowrap font-semibold text-lux-navy">
                  {formatearImporte(linea.importe)}
                </p>
              </div>
            ))}
          </div>

          {/* THE TRIBE 0036: incluidos de serie del barco (0 €, sin cargo) */}
          {incluidos.length > 0 ? (
            <div className="mb-6 rounded-xl border border-emerald-300/60 bg-emerald-50 p-4">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-emerald-900">
                <CheckCircle2 size={16} className="shrink-0 text-emerald-600" />
                Incluido de serie en tu barco · sin coste (Included on board · 0 €)
              </p>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {incluidos.map((incluido) => (
                  <li
                    key={incluido.nombre}
                    className="rounded-full border border-emerald-200 bg-white px-2.5 py-1 text-xs font-medium text-emerald-900"
                  >
                    {incluido.nombre} · 0 €
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="mb-6 space-y-1 rounded-xl border border-slate-900/8 bg-lux-ivory p-4">
            <div className="flex justify-between text-sm text-slate-600">
              <span>Total hoy</span>
              <span className="font-bold text-lux-ink">{formatearImporte(pagoInicial)}</span>
            </div>
            <div className="flex justify-between text-sm text-slate-500">
              <span>Saldo el día del charter (al armador)</span>
              <span>{formatearImporte(saldoBarco)}</span>
            </div>
          </div>

          {propuesta.modalidadTarifa === 'todo_incluido' ? (
            <div className="mb-6 flex items-start gap-2 rounded-xl border border-emerald-300/60 bg-emerald-50 p-4">
              <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600" />
              <p className="text-sm font-medium text-emerald-900">
                Tarifa todo incluido: barco, capitán, combustible e IVA incluidos (
                <span className="font-semibold">All-inclusive: Boat, Captain, Fuel &amp; VAT included</span>
                ).
              </p>
            </div>
          ) : propuesta.modalidadTarifa === 'solo_barco' ? (
            <div className="mb-6 flex items-start gap-2 rounded-xl border border-amber-300/60 bg-amber-50 p-4">
              <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600" />
              <p className="text-sm font-medium text-amber-900">
                Solo barco: el combustible (según consumo), el capitán (si aplica) y el 21 % de IVA se
                pagan aparte en el embarque (
                <span className="font-semibold">
                  Boat only — Fuel (by consumption), Captain (if applicable) and 21% VAT are paid
                  separately at embarkation
                </span>
                ).
              </p>
            </div>
          ) : null}

          {fichaPdfUrl ? (
            <a
              href={fichaPdfUrl}
              target="_blank"
              rel="noreferrer"
              className="group mb-6 flex w-full items-center justify-between gap-3 rounded-2xl border border-lux-champagne/40 bg-lux-champagne/5 px-4 py-3.5 text-left transition-all duration-300 hover:-translate-y-0.5 hover:border-lux-champagne/70 hover:bg-lux-champagne/10"
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-lux-navy to-lux-sea text-white shadow-[0_10px_20px_-12px_rgba(7,26,47,0.9)]">
                  <FileText size={18} />
                </span>
                <span className="min-w-0">
                  <span className="block text-[10px] font-bold uppercase tracking-[0.16em] text-lux-champagne">
                    Documentación
                  </span>
                  <span className="block truncate font-display text-base font-semibold text-lux-navy">
                    Descargar Ficha Técnica (PDF)
                  </span>
                </span>
              </span>
              <Download size={18} className="shrink-0 text-lux-champagne" />
            </a>
          ) : null}

          {confirmada ? (
            <>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center">
                <p className="flex items-center justify-center gap-2 text-lg font-bold text-emerald-700">
                  <CheckCircle2 size={20} /> ¡Reserva confirmada!
                </p>
                <p className="mt-1 text-sm text-emerald-800/80">
                  Hemos recibido el pago de {formatearImporte(pagoInicial)}. Nos vemos a bordo.
                </p>
              </div>

              {!contrato.firmado ? (
                <div className="mt-4 rounded-2xl border border-slate-900/8 bg-white p-5 shadow-[var(--shadow-card)]">
                  <p className="text-center text-[10px] font-bold uppercase tracking-widest text-slate-500">
                    Contrato a nombre del capitán
                  </p>
                  <p className="mt-1 text-center text-sm text-slate-600">
                    Firma tu contrato para desbloquear tu pase de embarque con QR.
                  </p>
                  <div className="mt-4">
                    <FirmaContrato
                      propuestaId={propuesta.id}
                      contrato={contrato}
                      onFirmado={() => router.refresh()}
                    />
                  </div>
                </div>
              ) : contrato.firmado ? (
                <>
                  <div className="mt-4 rounded-2xl border border-slate-900/8 bg-white p-5 shadow-[var(--shadow-card)]">
                    <p className="flex items-center justify-center gap-2 text-sm font-bold text-emerald-700">
                      <CheckCircle2 size={16} /> Contrato firmado
                    </p>
                    <p className="mt-1 text-center text-xs text-slate-600">
                      Titular: {contrato.titularNombre ?? '—'}
                      {contrato.titularDocumento ? ` · ${contrato.titularDocumento}` : ''}
                      {contrato.capitanNombre ? ` · Capitán: ${contrato.capitanNombre}` : ''}
                    </p>
                    {contrato.acompanantes.length > 0 ? (
                      <ul className="mt-2 space-y-1 text-center text-xs text-slate-500">
                        {contrato.acompanantes.map((acompanante, indice) => (
                          <li key={`${acompanante.nombre}-${indice}`}>
                            {acompanante.nombre}
                            {acompanante.documento ? ` · ${acompanante.documento}` : ''}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {contrato.firmaDatos ? (
                      <div className="mt-3 flex items-center justify-center gap-3">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={contrato.firmaDatos}
                          alt="Tu firma en el contrato"
                          className="h-16 rounded-md border border-slate-900/10 bg-white object-contain px-2"
                        />
                        <span className="text-[11px] text-slate-500">Tu firma</span>
                      </div>
                    ) : null}
                  </div>

                  {qrBoarding && checkinUrl ? (
                    <div className="mt-4 rounded-2xl border border-slate-900/8 bg-white p-5 text-center shadow-[var(--shadow-card)]">
                      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                        Pase de embarque
                      </p>
                      <Image
                        src={qrBoarding}
                        alt="QR de embarque"
                        width={190}
                        height={190}
                        className="mx-auto my-3 rounded-lg border border-slate-900/8 bg-white p-2"
                      />
                      <a
                        href={checkinUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="break-all text-xs text-lux-sea transition-colors hover:text-lux-navy"
                      >
                        {checkinUrl}
                      </a>
                      <p className="mt-2 text-xs text-slate-500">
                        Muestra este QR al capitán cuando embarquen. Es único para tu reserva.
                      </p>
                    </div>
                  ) : null}
                </>
              ) : null}
            </>
          ) : puedePagar ? (
            pagoAbierto ? (
              <PagoUnico
                propuestaId={propuesta.id}
                total={pagoInicial}
                moneda={propuesta.moneda}
                publishableKey={publishableKey}
                onPagado={() => router.refresh()}
              />
            ) : (
              <div className="space-y-3">
                <button
                  onClick={() => setPagoAbierto(true)}
                  className={`flex w-full items-center justify-center gap-2 rounded-xl py-4 text-lg font-bold text-white shadow-[var(--shadow-glow-sea)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_24px_48px_-22px_rgba(2,132,199,0.85)] ${aplicarDiseno ? '' : 'bg-gradient-to-r from-lux-sea to-lux-turquoise'}`}
                  style={{ background: fondoBarra }}
                >
                  <CreditCard size={24} /> Pagar {formatearImporte(pagoInicial)} y confirmar
                </button>
                <p className="text-center text-xs text-slate-500">
                  La reserva se confirma solo cuando el pago se completa. Todavía no se ha hecho
                  ningún cargo: la tarjeta se introduce en el siguiente paso.
                </p>
              </div>
            )
          ) : (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-center">
              <p className="flex items-center justify-center gap-2 text-lg font-bold text-amber-800">
                <Clock size={20} /> La retención de la franja ha caducado
              </p>
              <p className="mt-1 text-sm text-amber-900/80">
                No se ha realizado ningún cargo. Pide una nueva propuesta a tu agencia para
                reservar esta fecha.
              </p>
            </div>
          )}
        </section>

        {/* WhatsApp Directo del agente (Bloque 1: sustituye al chat interno) */}
        {whatsappUrl ? (
          <section className={`${claseTarjeta} relative overflow-hidden`}>
            <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-emerald-500 via-lux-champagne to-transparent" />
            <div className="flex flex-col gap-5 p-6 md:flex-row md:items-center md:justify-between md:p-7">
              <div className="flex items-start gap-4">
                <span className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#25D366] text-white shadow-[0_16px_30px_-16px_rgba(37,211,102,0.9)]">
                  <WhatsappIcono className="h-7 w-7" />
                </span>
                <div className="min-w-0">
                  <p className="lux-eyebrow text-emerald-600">Atención directa</p>
                  <h3 className="mt-1 font-display text-xl font-semibold tracking-tight text-lux-ink md:text-2xl">
                    Habla con tu agente por WhatsApp
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">
                    Resuelve cualquier duda de tu charter al instante. Se abrirá el chat con{' '}
                    {propuesta.agenciaNombre} y el mensaje ya escrito con los datos de tu propuesta.
                  </p>
                </div>
              </div>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#25D366] px-5 py-3.5 text-sm font-bold text-white shadow-[0_16px_32px_-16px_rgba(37,211,102,0.9)] transition-transform hover:-translate-y-0.5 hover:bg-[#1FBE5B]"
              >
                <WhatsappIcono className="h-5 w-5" /> Abrir WhatsApp
              </a>
            </div>
          </section>
        ) : null}
      </div>

      <FooterLegal className="mt-2" />

      {/* Botón flotante de WhatsApp */}
      {whatsappUrl ? (
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noreferrer"
          aria-label="Escribir por WhatsApp a tu agencia"
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-[#25D366] px-4 py-3 text-sm font-bold text-white shadow-[0_18px_40px_-12px_rgba(37,211,102,0.75)] transition-transform hover:-translate-y-0.5 md:bottom-7 md:right-7"
        >
          <WhatsappIcono className="h-5 w-5" />
          <span className="hidden sm:inline">WhatsApp</span>
        </a>
      ) : null}
    </div>
  );
}

/**
 * Glifo de WhatsApp: `lucide-react` no incluye iconos de marca, así que se pinta
 * el logotipo en SVG con `currentColor`.
 */
function WhatsappIcono({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.966 1.164-.198.199-.396.223-.693.075-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.019-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.05-.52-.099-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51a12.8 12.8 0 0 0-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.999-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893A11.821 11.821 0 0 0 20.463 3.488" />
    </svg>
  );
}
