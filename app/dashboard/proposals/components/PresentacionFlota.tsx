"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/utils/client";
import { createPortal } from 'react-dom';
import { obtenerContextoSesion } from "@/app/actions/sesion";
import { eliminarMediaAgenciaBarco, guardarMediaAgenciaBarco } from "@/app/actions/media-agencia";
import { tieneTipo } from "@/utils/sesion";
import {
  MIME_POR_TIPO,
  TIPOS_IMAGEN,
  extensionSegura,
  validarArchivoSeguro,
  TAMANO_MAXIMO_IMAGEN_BYTES,
  type TipoArchivoSeguro,
} from "@/utils/archivos-seguros";
import { toast } from "sonner";
import {
  CheckCircle2,
  FileText,
  ImagePlus,
  Images,
  LoaderCircle,
  RotateCcw,
  Save,
  Ship,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

/**
 * «Personalizar presentación de flota» (Bloque 1 de mejoras, v3 §3.3 y §5.2).
 *
 * La agencia, para cada barco autorizado por sus acuerdos, puede:
 *   * subir sus **propias fotos** (bucket `barcos-media`, carpeta propia),
 *   * decidir si el portal **suma las fotos del armador**
 *     (`incluir_fotos_armador`),
 *   * decidir si el cliente ve el botón **«Descargar Ficha Técnica (PDF)»**
 *     (`mostrar_ficha_pdf`).
 *
 * Todo se guarda en `public.barco_media_agencia` con RLS estricto por agencia.
 * El componente solo se muestra cuando la empresa activa es una agencia.
 */

const BUCKET = "barcos-media";
const TIPOS_PERMITIDOS = ["image/jpeg", "image/png", "image/webp", "image/avif"];
const TAMANO_MAXIMO = TAMANO_MAXIMO_IMAGEN_BYTES; // 25 MB (Bloque D; bucket 50 MiB)
const MAX_FOTOS = 20;

const ETIQUETA = "mb-1 block text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500";

type BarcoAgencia = {
  id: string;
  nombre: string;
  imagenes: string[];
  fichaPdfUrl: string | null;
};

type ConfigBarco = {
  imagenes: string[];
  incluirFotosArmador: boolean;
  mostrarFichaPdf: boolean;
};

const CONFIG_POR_DEFECTO: ConfigBarco = {
  imagenes: [],
  incluirFotosArmador: true,
  mostrarFichaPdf: true,
};

const soloUrls = (valor: unknown): string[] =>
  Array.isArray(valor)
    ? valor.filter((url): url is string => typeof url === "string" && url.trim().length > 0)
    : [];

/** Ruta dentro del bucket a partir de su URL pública (para poder borrarla). */
function rutaEnBucket(url: string, bucket = BUCKET): string | null {
  const marcador = `/object/public/${bucket}/`;
  const indice = url.indexOf(marcador);
  if (indice === -1) return null;
  return decodeURIComponent(url.slice(indice + marcador.length).split("?")[0]);
}

export default function PresentacionFlota() {
  const supabase = useMemo(() => createClient(), []);
  const inputFotos = useRef<HTMLInputElement>(null);

  const [puedeGestionar, setPuedeGestionar] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [barcos, setBarcos] = useState<BarcoAgencia[]>([]);
  const [configs, setConfigs] = useState<Record<string, ConfigBarco>>({});
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const [config, setConfig] = useState<ConfigBarco>(CONFIG_POR_DEFECTO);
  const [subiendo, setSubiendo] = useState<{ hechas: number; total: number } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const barcoActual = barcos.find((barco) => barco.id === seleccionado) ?? null;

  // Sin `setCargando(true)` al inicio: la carga inicial nace en `true`.
  const cargar = useCallback(async () => {
    const contexto = await obtenerContextoSesion();
    const empresa = contexto?.empresaActiva ?? null;
    const autorizado = Boolean(contexto?.esAdminPlataforma) || tieneTipo(empresa, "agencia");

    setPuedeGestionar(autorizado);
    if (!autorizado) {
      setCargando(false);
      return;
    }

    const [barcosRes, mediaRes] = await Promise.all([
      // 0058: la flota histórica importada de los PDF no se presenta a clientes.
      supabase
        .from("barcos")
        .select("id, nombre, imagenes, ficha_pdf_url")
        .eq("es_historico", false)
        .order("nombre", { ascending: true }),
      supabase
        .from("barco_media_agencia")
        .select("barco_id, imagenes, incluir_fotos_armador, mostrar_ficha_pdf"),
    ]);

    if (barcosRes.error) setError(barcosRes.error.message);
    else {
      setBarcos(
        (barcosRes.data ?? []).map((barco) => ({
          id: barco.id,
          nombre: barco.nombre,
          imagenes: soloUrls(barco.imagenes),
          fichaPdfUrl: barco.ficha_pdf_url ?? null,
        }))
      );
    }

    if (mediaRes.data) {
      const mapa: Record<string, ConfigBarco> = {};
      mediaRes.data.forEach((fila) => {
        mapa[fila.barco_id] = {
          imagenes: soloUrls(fila.imagenes),
          incluirFotosArmador: fila.incluir_fotos_armador !== false,
          mostrarFichaPdf: fila.mostrar_ficha_pdf !== false,
        };
      });
      setConfigs(mapa);
    }

    setCargando(false);
  }, [supabase]);

  useEffect(() => {
    const cargarInicial = async () => {
      await cargar();
    };
    void cargarInicial();
  }, [cargar]);

  const abrir = () => {
    setAbierto(true);
    setError(null);
    void cargar();
  };

  const seleccionarBarco = (barco: BarcoAgencia) => {
    setSeleccionado(barco.id);
    setError(null);
    setConfig(configs[barco.id] ?? CONFIG_POR_DEFECTO);
  };

  const guardar = async (
    siguiente: ConfigBarco,
    mensaje: string,
    barco: BarcoAgencia
  ): Promise<boolean> => {
    setGuardando(true);
    const resultado = await guardarMediaAgenciaBarco({
      barcoId: barco.id,
      imagenes: siguiente.imagenes,
      incluirFotosArmador: siguiente.incluirFotosArmador,
      mostrarFichaPdf: siguiente.mostrarFichaPdf,
    });
    setGuardando(false);

    if (!resultado.ok) {
      setError(resultado.error);
      toast.error(resultado.error);
      return false;
    }

    setConfigs((previos) => ({ ...previos, [barco.id]: siguiente }));
    setConfig(siguiente);
    toast.success(mensaje);
    return true;
  };

  const subirFotos = async (archivos: File[]) => {
    if (!barcoActual) return;
    setError(null);

    // Fase 8: se comprueba el contenido real (Magic Bytes). La ruta y el MIME que
    // se envían a Storage salen del formato detectado, no de lo que declare el
    // navegador (evita fotos disfrazadas o ejecutables renombrados).
    const validos: Array<{ archivo: File; tipo: TipoArchivoSeguro }> = [];
    const rechazados: string[] = [];

    for (const archivo of archivos) {
      const revision = await validarArchivoSeguro(archivo, {
        tiposPermitidos: TIPOS_IMAGEN,
        tamanoMaximo: TAMANO_MAXIMO,
      });
      if (revision.ok) validos.push({ archivo, tipo: revision.tipo });
      else rechazados.push(revision.error);
    }

    if (rechazados.length > 0) {
      toast.warning(
        rechazados.length === 1
          ? rechazados[0]
          : `${rechazados.length} archivos ignorados: ${rechazados[0]}`
      );
    }
    if (validos.length === 0) {
      setError("Ningún archivo es válido. Usa JPG, PNG, WEBP o AVIF de hasta 25 MB.");
      return;
    }
    if (config.imagenes.length + validos.length > MAX_FOTOS) {
      setError(`Máximo ${MAX_FOTOS} fotos propias por barco. Elimina alguna antes de subir más.`);
      return;
    }

    const { data: sesion } = await supabase.auth.getUser();
    const authId = sesion?.user?.id;
    if (!authId) {
      setError("Sesión no válida: vuelve a iniciar sesión.");
      return;
    }

    setSubiendo({ hechas: 0, total: validos.length });
    const urls: string[] = [];

    for (let indice = 0; indice < validos.length; indice += 1) {
      const { archivo, tipo } = validos[indice];
      const ruta = `${authId}/${barcoActual.id}/agencia-${crypto.randomUUID()}-${indice}.${extensionSegura(tipo)}`;

      const { error: errorSubida } = await supabase.storage.from(BUCKET).upload(ruta, archivo, {
        cacheControl: "3600",
        upsert: false,
        contentType: MIME_POR_TIPO[tipo],
      });

      if (errorSubida) {
        setError(errorSubida.message);
      } else {
        const { data: publica } = supabase.storage.from(BUCKET).getPublicUrl(ruta);
        urls.push(publica.publicUrl);
      }

      setSubiendo({ hechas: indice + 1, total: validos.length });
    }

    setSubiendo(null);
    if (urls.length === 0) return;

    const siguiente: ConfigBarco = { ...config, imagenes: [...config.imagenes, ...urls] };
    const guardado = await guardar(
      siguiente,
      urls.length === 1 ? "Foto de la agencia añadida" : `${urls.length} fotos de la agencia añadidas`,
      barcoActual
    );
    if (!guardado) setConfig(config);
  };

  const eliminarFoto = async (indice: number) => {
    if (!barcoActual) return;
    const url = config.imagenes[indice];
    const siguiente: ConfigBarco = {
      ...config,
      imagenes: config.imagenes.filter((_, posicion) => posicion !== indice),
    };
    setConfig(siguiente);

    const ruta = rutaEnBucket(url);
    if (ruta) await supabase.storage.from(BUCKET).remove([ruta]);

    await guardar(siguiente, "Foto eliminada de tu presentación", barcoActual);
  };

  const alternarArmador = async (valor: boolean) => {
    if (!barcoActual) return;
    const siguiente = { ...config, incluirFotosArmador: valor };
    setConfig(siguiente);
    await guardar(
      siguiente,
      valor ? "Se sumarán las fotos del armador" : "Solo se mostrarán tus fotos",
      barcoActual
    );
  };

  const alternarFicha = async (valor: boolean) => {
    if (!barcoActual) return;
    const siguiente = { ...config, mostrarFichaPdf: valor };
    setConfig(siguiente);
    await guardar(
      siguiente,
      valor ? "El cliente podrá descargar la ficha PDF" : "La ficha PDF deja de mostrarse",
      barcoActual
    );
  };

  const restablecer = async () => {
    if (!barcoActual) return;
    setGuardando(true);

    const resultado = await eliminarMediaAgenciaBarco({ barcoId: barcoActual.id });
    if (!resultado.ok) {
      setGuardando(false);
      setError(resultado.error);
      toast.error(resultado.error);
      return;
    }

    const rutas = config.imagenes.map((url) => rutaEnBucket(url)).filter((ruta): ruta is string => Boolean(ruta));
    if (rutas.length > 0) await supabase.storage.from(BUCKET).remove(rutas);

    setConfigs((previos) => {
      const copia = { ...previos };
      delete copia[barcoActual.id];
      return copia;
    });
    setConfig(CONFIG_POR_DEFECTO);
    setGuardando(false);
    toast.success("Presentación restablecida: el portal usará las fotos del armador.");
  };

  if (!puedeGestionar) return null;

  return (
    <>
      <button data-seccion-tour="presentacion-flota" type="button" onClick={abrir} className="btn-lux-ghost w-full sm:w-auto">
        <Sparkles size={17} /> Personalizar presentación de flota
      </button>

      {abierto && typeof document !== 'undefined' ? createPortal(
        <div style={{ position: 'fixed', inset: 0, zIndex: 9998 }} className="bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-4xl max-h-[88vh] overflow-hidden flex flex-col rounded-2xl bg-white text-slate-900 shadow-2xl">
            <header className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-900/8 px-5 py-4">
              <div>
                <p className="lux-eyebrow text-lux-champagne">Presentación de flota</p>
                <h2 className="mt-1 font-display text-xl font-semibold tracking-tight text-lux-ink">
                  Personalizar presentación de flota
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Sube tus propias fotos para cada barco autorizado y elige qué ve el cliente en su
                  propuesta.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAbierto(false)}
                className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-900/5 hover:text-lux-ink"
                aria-label="Cerrar"
              >
                <X size={18} />
              </button>
            </header>

            <div className="grid flex-1 overflow-hidden md:grid-cols-[260px_1fr]">
              {/* LISTA DE BARCOS AUTORIZADOS */}
              <aside className="custom-scrollbar max-h-56 overflow-y-auto border-b border-slate-900/8 bg-lux-ivory/60 p-3 md:max-h-none md:border-b-0 md:border-r">
                <p className={ETIQUETA}>Flota de tus acuerdos</p>
                {cargando ? (
                  <p className="mt-3 flex items-center gap-2 text-xs text-slate-500">
                    <LoaderCircle size={13} className="animate-spin" /> Cargando flota…
                  </p>
                ) : barcos.length === 0 ? (
                  <p className="mt-3 rounded-xl border border-dashed border-slate-900/12 bg-white px-3 py-3 text-xs text-slate-500">
                    Todavía no tienes barcos autorizados. Pide a un armador un acuerdo de flota.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {barcos.map((barco) => {
                      const configurado = configs[barco.id];
                      const portada = configurado?.imagenes[0] ?? barco.imagenes[0] ?? null;
                      return (
                        <li key={barco.id}>
                          <button
                            type="button"
                            onClick={() => seleccionarBarco(barco)}
                            className={`flex w-full items-center gap-2.5 rounded-xl border px-2 py-2 text-left transition-colors ${
                              seleccionado === barco.id
                                ? "border-lux-turquoise/60 bg-white ring-1 ring-lux-turquoise/30"
                                : "border-transparent bg-white/70 hover:border-slate-900/10 hover:bg-white"
                            }`}
                          >
                            <span className="h-9 w-12 shrink-0 overflow-hidden rounded-lg border border-slate-900/10 bg-slate-100">
                              {portada ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={portada}
                                  alt={`Portada de ${barco.nombre}`}
                                  className="h-full w-full object-cover"
                                  loading="lazy"
                                />
                              ) : (
                                <span className="flex h-full w-full items-center justify-center text-slate-400">
                                  <Ship size={14} />
                                </span>
                              )}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium text-lux-ink">
                                {barco.nombre}
                              </span>
                              <span className="block text-[10px] text-slate-500">
                                {configurado
                                  ? `${configurado.imagenes.length} foto(s) propia(s)`
                                  : "Sin personalizar"}
                              </span>
                            </span>
                            {configurado ? (
                              <CheckCircle2 size={13} className="shrink-0 text-emerald-600" />
                            ) : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </aside>

              {/* PANEL DEL BARCO SELECCIONADO */}
              <div className="custom-scrollbar flex-1 space-y-5 overflow-y-auto p-4 md:p-5">
                {!barcoActual ? (
                  <p className="rounded-2xl border border-dashed border-slate-900/12 bg-lux-ivory/60 px-4 py-10 text-center text-sm text-slate-500">
                    Selecciona un barco de la lista para personalizar su presentación.
                  </p>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display text-xl font-semibold tracking-tight text-lux-ink">
                          {barcoActual.nombre}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {config.imagenes.length} de {MAX_FOTOS} fotos propias ·{" "}
                          {barcoActual.imagenes.length} foto(s) del armador
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void restablecer()}
                        disabled={guardando}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-900/12 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-rose-200 hover:text-rose-600 disabled:opacity-50"
                      >
                        <RotateCcw size={13} /> Restablecer
                      </button>
                    </div>

                    <section>
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <p className={ETIQUETA}>Tus fotos para este barco</p>
                        <button
                          type="button"
                          onClick={() => inputFotos.current?.click()}
                          disabled={Boolean(subiendo) || config.imagenes.length >= MAX_FOTOS}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-lux-turquoise/40 bg-white px-3 py-1.5 text-xs font-semibold text-lux-sea transition-colors hover:bg-lux-turquoise/5 disabled:opacity-50"
                        >
                          <ImagePlus size={14} /> Añadir fotos
                        </button>
                      </div>

                      <input
                        ref={inputFotos}
                        type="file"
                        multiple
                        accept={TIPOS_PERMITIDOS.join(",")}
                        className="hidden"
                        onChange={(evento) => {
                          const archivos = Array.from(evento.target.files ?? []);
                          void subirFotos(archivos);
                          evento.target.value = "";
                        }}
                      />

                      <button
                        type="button"
                        onClick={() => inputFotos.current?.click()}
                        className="flex w-full flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-lux-champagne/50 bg-lux-ivory/60 px-4 py-6 text-center transition-colors hover:border-lux-turquoise/70 hover:bg-lux-turquoise/5"
                      >
                        {subiendo ? (
                          <>
                            <LoaderCircle size={22} className="animate-spin text-lux-sea" />
                            <span className="text-sm font-semibold text-lux-ink">
                              Subiendo {subiendo.hechas} de {subiendo.total} fotos…
                            </span>
                          </>
                        ) : (
                          <>
                            <ImagePlus size={22} className="text-lux-sea" />
                            <span className="text-sm font-semibold text-lux-ink">
                              Sube las fotos de tu agencia
                            </span>
                            <span className="text-[11px] text-slate-500">
                              JPG, PNG, WEBP o AVIF hasta 25 MB · la primera es la portada
                            </span>
                          </>
                        )}
                      </button>

                      {config.imagenes.length > 0 ? (
                        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                          {config.imagenes.map((url, indice) => (
                            <div
                              key={`${url}-${indice}`}
                              className="group relative overflow-hidden rounded-xl border border-slate-900/10 bg-white"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={url}
                                alt={`Foto propia ${indice + 1} de ${barcoActual.nombre}`}
                                className="h-24 w-full object-cover"
                                loading="lazy"
                              />
                              {indice === 0 ? (
                                <span className="absolute left-1.5 top-1.5 rounded-full bg-lux-champagne px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white shadow-sm">
                                  Portada
                                </span>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => void eliminarFoto(indice)}
                                title="Eliminar foto"
                                className="absolute right-1.5 top-1.5 rounded-full bg-white/90 p-1.5 text-slate-500 shadow-sm transition-colors hover:text-rose-600"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-3 rounded-xl border border-slate-900/8 bg-slate-50 px-3 py-2.5 text-xs text-slate-500">
                          Sin fotos propias: el cliente verá las fotos del armador.
                        </p>
                      )}
                    </section>

                    <section className="space-y-3 rounded-2xl border border-slate-900/8 bg-lux-ivory/70 p-4">
                      <p className={ETIQUETA}>Qué ve el cliente en su propuesta</p>

                      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-900/8 bg-white p-3">
                        <input
                          type="checkbox"
                          checked={config.incluirFotosArmador}
                          onChange={(evento) => void alternarArmador(evento.target.checked)}
                          className="mt-0.5 h-4 w-4 accent-lux-sea"
                        />
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5 text-sm font-medium text-lux-ink">
                            <Images size={14} className="text-slate-400" /> Sumar las fotos del
                            armador
                          </span>
                          <span className="mt-0.5 block text-[11px] text-slate-500">
                            Tus fotos se muestran primero y después las del armador. Si lo
                            desactivas, el cliente solo verá tu galería.
                          </span>
                        </span>
                      </label>

                      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-900/8 bg-white p-3">
                        <input
                          type="checkbox"
                          checked={config.mostrarFichaPdf}
                          onChange={(evento) => void alternarFicha(evento.target.checked)}
                          className="mt-0.5 h-4 w-4 accent-lux-sea"
                        />
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5 text-sm font-medium text-lux-ink">
                            <FileText size={14} className="text-slate-400" /> Mostrar descarga de la
                            ficha técnica
                          </span>
                          <span className="mt-0.5 block text-[11px] text-slate-500">
                            {barcoActual.fichaPdfUrl
                              ? "El cliente podrá descargar el PDF del armador desde su propuesta."
                              : "Este barco aún no tiene ficha PDF: el armador debe subirla en Flota."}
                          </span>
                        </span>
                      </label>
                    </section>

                    {error ? (
                      <p
                        role="alert"
                        className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm font-medium text-rose-700"
                      >
                        {error}
                      </p>
                    ) : null}
                  </>
                )}
              </div>
            </div>

            <footer className="flex shrink-0 flex-col gap-2 border-t border-slate-900/8 bg-slate-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                {guardando ? (
                  <>
                    <LoaderCircle size={13} className="animate-spin text-lux-sea" /> Guardando…
                  </>
                ) : (
                  "Los cambios se guardan solos en cuanto los haces."
                )}
              </p>
              <button
                type="button"
                onClick={() => setAbierto(false)}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-lux-sea to-lux-turquoise px-4 py-2.5 text-sm font-semibold text-white shadow-[var(--shadow-glow-sea)] transition-transform hover:-translate-y-0.5"
              >
                <Save size={16} /> Listo
              </button>
            </footer>
          </div>
        </div>
      , document.body) : null}
    </>
  );
}


