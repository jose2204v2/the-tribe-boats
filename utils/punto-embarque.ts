import { z } from "zod";
import { UUID_BARCO } from "./ficha-barco";

/**
 * Punto de embarque del barco (migración 0057).
 *
 * Columnas de `barcos`:
 * - `embarque_direccion` → texto legible («Club Nàutic Sant Antoni…») que se
 *   pinta en el pase público `/checkin/[token]`.
 * - `embarque_lat` / `embarque_lng` → coordenadas opcionales; si están, mandan
 *   sobre la dirección al construir el mapa embebido.
 * - `embarque_maps_url` → enlace de Google Maps para el botón «Abrir en Google
 *   Maps» (se aceptan enlaces cortos `goo.gl/maps/…`, los que usa la operación
 *   diaria al compartir la ubicación por WhatsApp).
 *
 * Módulo puro (sin Supabase) para importarse en cliente y servidor, igual que
 * `utils/ficha-barco.ts`.
 */

export type PuntoEmbarque = {
  direccion: string | null;
  lat: number | null;
  lng: number | null;
  maps_url: string | null;
};

export const PUNTO_EMBARQUE_VACIO: PuntoEmbarque = {
  direccion: null,
  lat: null,
  lng: null,
  maps_url: null,
};

/** Fila de `barcos` con las columnas del punto de embarque. */
export type FilaEmbarque = {
  embarque_direccion?: string | null;
  embarque_lat?: number | string | null;
  embarque_lng?: number | string | null;
  embarque_maps_url?: string | null;
};

/* -----------------------------------------------------------------------------
 * Normalización
 * -------------------------------------------------------------------------- */

function textoLimite(valor: unknown, max: number): string | null {
  if (typeof valor !== "string") return null;
  const limpio = valor.trim().slice(0, max);
  return limpio === "" ? null : limpio;
}

function coordenada(valor: unknown, limite: number): number | null {
  let numero = Number.NaN;
  if (typeof valor === "number") numero = valor;
  else if (typeof valor === "string" && valor.trim() !== "") {
    numero = Number(valor.replace(",", "."));
  }
  if (!Number.isFinite(numero) || Math.abs(numero) > limite) return null;
  return Math.round(numero * 1e6) / 1e6;
}

/** Solo se aceptan enlaces https de Google Maps (nada de `javascript:`). */
export function normalizarUrlMapa(valor: unknown): string | null {
  const texto = textoLimite(valor, 500);
  if (!texto || !/^https:\/\//i.test(texto)) return null;
  let url: URL;
  try {
    url = new URL(texto);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const esGoogle =
    host === "goo.gl" ||
    host === "maps.app.goo.gl" ||
    host === "google.com" ||
    host === "maps.google.com" ||
    /^google\.[a-z.]{2,}$/.test(host) ||
    /^maps\.google\.[a-z.]{2,}$/.test(host);
  if (!esGoogle) return null;
  return url.toString();
}

/** Convierte una fila de `barcos` al punto de embarque canónico. */
export function normalizarPuntoEmbarque(fila: FilaEmbarque | null | undefined): PuntoEmbarque {
  if (!fila) return PUNTO_EMBARQUE_VACIO;
  const lat = coordenada(fila.embarque_lat, 90);
  const lng = coordenada(fila.embarque_lng, 180);
  const hayCoordenadas = lat !== null && lng !== null;
  return {
    direccion: textoLimite(fila.embarque_direccion, 300),
    // Media pareja de coordenadas no sitúa nada: se descartan las dos.
    lat: hayCoordenadas ? lat : null,
    lng: hayCoordenadas ? lng : null,
    maps_url: normalizarUrlMapa(fila.embarque_maps_url),
  };
}

/** ¿Hay algo que enseñar en el pase (dirección, coordenadas o enlace)? */
export function tienePuntoEmbarque(punto: PuntoEmbarque): boolean {
  return Boolean(punto.direccion || (punto.lat !== null && punto.lng !== null) || punto.maps_url);
}

/* -----------------------------------------------------------------------------
 * URLs de Google Maps
 * -------------------------------------------------------------------------- */

/** Texto de búsqueda: coordenadas si existen, si no la dirección. */
function consultaMapa(punto: PuntoEmbarque): string | null {
  if (punto.lat !== null && punto.lng !== null) return `${punto.lat},${punto.lng}`;
  return punto.direccion;
}

/**
 * URL del mapa embebido (sin clave de API): `https://www.google.com/maps?q=…&output=embed`.
 * Devuelve `null` si el barco no tiene punto de embarque.
 */
export function urlMapaEmbed(punto: PuntoEmbarque): string | null {
  const consulta = consultaMapa(punto);
  if (!consulta) return null;
  const parametros = new URLSearchParams({
    q: consulta,
    output: "embed",
    hl: "es",
    z: "15",
  });
  return `https://www.google.com/maps?${parametros.toString()}`;
}

/**
 * URL del botón «Abrir en Google Maps»: manda el enlace guardado por el armador
 * (short link de la operación) y, si no lo hay, se abre la búsqueda por
 * coordenadas o dirección.
 */
export function urlMapaAbrir(punto: PuntoEmbarque): string | null {
  if (punto.maps_url) return punto.maps_url;
  const consulta = consultaMapa(punto);
  if (!consulta) return null;
  const parametros = new URLSearchParams({ api: "1", query: consulta });
  return `https://www.google.com/maps/search/?${parametros.toString()}`;
}

/* -----------------------------------------------------------------------------
 * Entrada del formulario (server action)
 * -------------------------------------------------------------------------- */

/** Payload que envía la ficha del barco a `guardarPuntoEmbarque`. */
export type PuntoEmbarqueInput = {
  barcoId: string;
  direccion?: string | null;
  lat?: number | string | null;
  lng?: number | string | null;
  mapsUrl?: string | null;
};

export const puntoEmbarqueSchema = z.object({
  barcoId: z.string().regex(UUID_BARCO, "Identificador de barco inválido"),
  direccion: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((valor) => textoLimite(valor, 300)),
  lat: z
    .union([z.number(), z.string(), z.null(), z.undefined()])
    .transform((valor) => coordenada(valor, 90)),
  lng: z
    .union([z.number(), z.string(), z.null(), z.undefined()])
    .transform((valor) => coordenada(valor, 180)),
  mapsUrl: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((valor) => normalizarUrlMapa(valor)),
});

/** Salida ya normalizada de `puntoEmbarqueSchema`. */
export type DatosPuntoEmbarque = z.output<typeof puntoEmbarqueSchema>;

/** Columnas de `barcos` que se escriben al guardar el punto de embarque. */
export function puntoEmbarqueAColumnas(datos: DatosPuntoEmbarque): {
  embarque_direccion: string | null;
  embarque_lat: number | null;
  embarque_lng: number | null;
  embarque_maps_url: string | null;
} {
  const hayCoordenadas = datos.lat !== null && datos.lng !== null;
  return {
    embarque_direccion: datos.direccion,
    embarque_lat: hayCoordenadas ? datos.lat : null,
    embarque_lng: hayCoordenadas ? datos.lng : null,
    embarque_maps_url: datos.mapsUrl,
  };
}
