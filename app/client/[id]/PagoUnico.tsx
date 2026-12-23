'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { loadStripe } from '@stripe/stripe-js';
import type { Stripe } from '@stripe/stripe-js';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { CreditCard, Lock, ShieldCheck } from 'lucide-react';
import { crearSetupIntentPago } from './actions';
import { formatearMoneda, type MonedaPortal } from './formato';

/**
 * Pago único con tarjeta y soporte de **3D Secure** (v3 §5.1–§5.2).
 *
 * El cobro real se hace en `/api/stripe/cobrar` con *direct charges* en cada
 * cuenta Connect. Si el banco emisor exige autenticación, el endpoint devuelve
 * los `client_secret` en `requires_action` y aquí se completan con
 * `stripe.handleNextAction({ clientSecret })` usando una instancia de Stripe.js
 * ligada a la cuenta conectada (`stripeAccount`). Después se reenvían los
 * PaymentIntents autenticados para que el servidor confirme la propuesta.
 */

/**
 * Marca de cuenta del modo «cobro directo» (migración 0043). Replica
 * `CUENTA_PLATAFORMA` de `utils/stripe.ts`, que es solo-servidor.
 */
const CUENTA_PLATAFORMA = 'plataforma';

type Accion3DS = {
  paymentIntentId: string;
  clientSecret: string;
  stripeAccount: string;
  empresa: string;
  importe: number;
};

type CobroCompletado = { paymentIntentId: string; stripeAccount: string };

type RespuestaCobro = {
  ok?: boolean;
  error?: string;
  requiresAction?: boolean;
  acciones?: Accion3DS[];
  cobrosCompletados?: CobroCompletado[];
};

async function pedirCobro(cuerpo: Record<string, unknown>): Promise<RespuestaCobro | null> {
  const response = await fetch('/api/stripe/cobrar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
  });

  return (await response.json().catch(() => null)) as RespuestaCobro | null;
}

function FormularioPago({
  propuestaId,
  total,
  moneda,
  publishableKey,
  onPagado,
}: {
  propuestaId: string;
  total: number;
  moneda: MonedaPortal;
  publishableKey: string;
  onPagado: () => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const router = useRouter();
  const [procesando, setProcesando] = useState(false);
  const [autenticando, setAutenticando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [aceptaTerminos, setAceptaTerminos] = useState(false);

  // Cada cuenta conectada necesita su propia instancia de Stripe.js para
  // completar la autenticación del banco sobre su PaymentIntent. La caché vive
  // en un ref (fuera del render) para no mutar valores derivados de hooks.
  const stripesPorCuenta = useRef(new Map<string, Promise<Stripe | null>>());

  const stripeDeCuenta = useCallback(
    (stripeAccount: string) => {
      const cache = stripesPorCuenta.current;
      const existente = cache.get(stripeAccount);
      if (existente) return existente;

      // Modo cobro directo (0043): `CUENTA_PLATAFORMA` no es una cuenta Connect
      // real, el cargo vive en la cuenta maestra, así que se usa la instancia
      // sin `stripeAccount`. Constante replicada de `utils/stripe.ts` (módulo
      // solo-servidor, no importable desde un componente cliente).
      const instancia =
        stripeAccount === CUENTA_PLATAFORMA
          ? loadStripe(publishableKey)
          : loadStripe(publishableKey, { stripeAccount });
      cache.set(stripeAccount, instancia);
      return instancia;
    },
    [publishableKey]
  );

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    // Sin `preventDefault` el formulario se envía al servidor y la página se
    // recarga sin llegar a llamar nunca a `/api/stripe/cobrar`.
    event.preventDefault();
    event.stopPropagation();

    if (procesando) return;

    if (!stripe || !elements) {
      setError(
        'El formulario de pago todavía se está preparando. Espera un segundo e inténtalo de nuevo.'
      );
      return;
    }

    setProcesando(true);
    setError(null);

    try {
      // Valida los campos del PaymentElement antes de confirmar.
      const { error: submitError } = await elements.submit();
      if (submitError) {
        setError(submitError.message ?? 'Revisa los datos de la tarjeta.');
        return;
      }

      const { error: setupError, setupIntent } = await stripe.confirmSetup({
        elements,
        confirmParams: { return_url: window.location.href },
        redirect: 'if_required',
      });

      if (setupError) {
        setError(setupError.message ?? 'No se pudo validar la tarjeta.');
        return;
      }
      if (!setupIntent) {
        setError('Stripe no devolvió el SetupIntent. Inténtalo de nuevo.');
        return;
      }

      const paymentMethodId =
        typeof setupIntent.payment_method === 'string'
          ? setupIntent.payment_method
          : setupIntent.payment_method?.id ?? null;

      if (!paymentMethodId) {
        setError('Stripe no devolvió el método de pago. Inténtalo de nuevo.');
        return;
      }

      const cuerpoBase = { propuestaId, paymentMethodId, setupIntentId: setupIntent.id, aceptaTerminos: true };
      let data = await pedirCobro(cuerpoBase);

      if (!data) {
        setError('No se pudo contactar con el servidor de pagos. Inténtalo de nuevo.');
        return;
      }

      // El banco exige autenticación 3D Secure: se completa aquí mismo con la
      // instancia de Stripe.js de la cuenta conectada que emitió el cargo.
      if (data.requiresAction) {
        setAutenticando(true);
        const completados: CobroCompletado[] = [...(data.cobrosCompletados ?? [])];

        for (const accion of data.acciones ?? []) {
          const stripeCuenta = await stripeDeCuenta(accion.stripeAccount);

          if (!stripeCuenta) {
            setError('No se pudo preparar la verificación del banco. Recarga la página.');
            return;
          }

          const resultado = await stripeCuenta.handleNextAction({
            clientSecret: accion.clientSecret,
          });

          if (resultado.error) {
            setError(
              resultado.error.message ??
                `El banco no ha confirmado la autenticación de ${accion.empresa}.`
            );
            return;
          }

          const intento = resultado.paymentIntent;
          if (!intento || intento.status !== 'succeeded') {
            setError(
              `La verificación de ${accion.empresa} no se completó (${
                intento?.status ?? 'desconocido'
              }). No se ha realizado ningún cargo.`
            );
            return;
          }

          completados.push({
            paymentIntentId: intento.id,
            stripeAccount: accion.stripeAccount,
          });
        }

        // Reconfirma con los cargos ya autenticados: el servidor verifica que
        // siguen cuadrando con el desglose y crea la reserva confirmada.
        data = await pedirCobro({ ...cuerpoBase, intentosCompletados: completados });

        if (!data) {
          setError(
            'No se pudo confirmar el pago tras la verificación del banco. Contacta con tu agencia.'
          );
          return;
        }
        setAutenticando(false);
      }

      if (!data.ok) {
        setError(data.error ?? 'El cobro no se pudo completar. Inténtalo de nuevo.');
        return;
      }

      setOk(true);
      onPagado();
      router.refresh();
    } catch (err) {
      console.error('Error al cobrar la reserva', err);
      setError(
        err instanceof Error
          ? `No se pudo completar el pago: ${err.message}`
          : 'No se pudo conectar con el servidor de pagos.'
      );
    } finally {
      setProcesando(false);
      setAutenticando(false);
    }
  };

  if (ok) {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center">
        <p className="text-lg font-bold text-emerald-700">¡Pago completado!</p>
        <p className="mt-1 text-sm text-emerald-800/80">
          Hemos recibido {formatearMoneda(total, moneda)}. Tu reserva queda confirmada.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <div className="rounded-xl bg-white p-4 ring-1 ring-slate-900/8">
        <PaymentElement options={{ layout: 'tabs' }} />
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"
        >
          {error}
        </p>
      ) : null}

      <label className="flex items-start gap-3 rounded-xl border border-slate-900/8 bg-white px-3 py-2.5 text-xs leading-relaxed text-slate-600">
        <input type="checkbox" checked={aceptaTerminos} onChange={(e) => setAceptaTerminos(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-lux-sea" />
        <span>
          Acepto las{' '}
          <Link href="/legal/condiciones" target="_blank" className="font-semibold text-lux-sea underline">condiciones de contratación</Link>
          , la política de cancelación mostrada y la excepción de desistimiento del art. 103.l) TRLGDCU para servicios de ocio con fecha determinada.
        </span>
      </label>

      <button
        type="submit"
        disabled={!stripe || procesando || !aceptaTerminos}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-lux-sea to-lux-turquoise py-4 text-lg font-bold text-white shadow-[var(--shadow-glow-sea)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_24px_48px_-22px_rgba(2,132,199,0.85)] disabled:opacity-50"
      >
        <CreditCard size={22} />
        {procesando
          ? autenticando
            ? 'Verificando con tu banco…'
            : 'Procesando pago...'
          : `Pagar ${formatearMoneda(total, moneda)}`}
      </button>

      <p className="flex items-center justify-center gap-1 text-[11px] text-slate-500">
        <ShieldCheck size={11} /> Tu banco puede pedir una verificación adicional (3D Secure).
      </p>
    </form>
  );
}

export default function PagoUnico({
  propuestaId,
  total,
  moneda = 'EUR',
  publishableKey,
  onPagado,
}: {
  propuestaId: string;
  total: number;
  /** 0053: moneda de la propuesta (EUR/USD/GBP). */
  moneda?: MonedaPortal;
  publishableKey: string | null;
  onPagado: () => void;
}) {
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const stripePromise = useMemo(
    () => (publishableKey ? loadStripe(publishableKey) : null),
    [publishableKey]
  );

  useEffect(() => {
    let activo = true;
    if (!publishableKey) return;

    crearSetupIntentPago({ propuestaId })
      .then((resultado) => {
        if (!activo) return;
        if (resultado.ok) setClientSecret(resultado.clientSecret);
        else setError(resultado.error);
      })
      .catch(() => {
        if (!activo) return;
        setError('No se pudo preparar el pago. Inténtalo de nuevo en unos segundos.');
      });

    return () => {
      activo = false;
    };
  }, [propuestaId, publishableKey]);

  if (!publishableKey) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        El pago con tarjeta aún no está configurado. Contacta con tu agencia.
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
        {error}
      </div>
    );
  }

  if (!clientSecret || !stripePromise) {
    return (
      <div className="rounded-xl border border-slate-900/8 bg-slate-50 p-6 text-center text-sm text-slate-500">
        Preparando el pago seguro...
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-2xl border border-slate-900/8 bg-slate-50 p-5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">
          Pago único seguro
        </p>
        <p className="font-display text-lg font-semibold text-lux-navy">{formatearMoneda(total, moneda)}</p>
      </div>

      <Elements
        stripe={stripePromise}
        options={{
          clientSecret,
          locale: 'es',
          appearance: { theme: 'stripe', labels: 'floating' },
        }}
      >
        <FormularioPago
          propuestaId={propuestaId}
          total={total}
          moneda={moneda}
          publishableKey={publishableKey}
          onPagado={onPagado}
        />
      </Elements>

      <p className="text-[11px] text-slate-500 flex items-center justify-center gap-1">
        <Lock size={11} /> Pago procesado por Stripe. La tarjeta se introduce una sola vez.
      </p>
    </div>
  );
}
