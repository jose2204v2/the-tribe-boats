"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ChevronDown, LoaderCircle, MapPin, Plus, Save, ShieldCheck, Trash2, Wrench } from "lucide-react";
import { guardarFichaBarco, guardarPuntoEmbarque, guardarSeguroPrivado } from "@/app/actions/ficha-barco";
import {
  AMENIDADES_SUGERIDAS,
  listaATexto,
  normalizarFichaExtendida,
  normalizarSeguroPrivado,
  textoALista,
} from "@/utils/ficha-barco";
import {
  normalizarPuntoEmbarque,
  urlMapaAbrir,
  urlMapaEmbed,
  type FilaEmbarque,
} from "@/utils/punto-embarque";

/**
 * Editor plegable de la ficha técnica extendida y del seguro privado (0048).
 *
 * - «Ficha técnica y rutas de combustible»: eslora, manga, calado, año, motor,
 *   potencia, velocidad crucero, puerto base, camarotes, amenidades, incluye,
 *   no incluye y una tabla editable de rutas con millas y litros.
 * - «Seguro (privado)»: aseguradora, póliza, vencimiento, cobertura, teléfono
 *   de asistencia y notas. Es dato interno del armador: no se pinta al cliente.
 * - «Punto de embarque» (0057): dirección, coordenadas y enlace de Google Maps
 *   que el cliente ve en su pase QR con el mapa embebido.
 *
 * Cada bloque se guarda por separado con su Server Action
 * (`guardarFichaBarco` / `guardarSeguroPrivado` / `guardarPuntoEmbarque`), que
 * valida con Zod y exige que la empresa activa sea la armadora del barco.
 */

export type BarcoFicha = {
  id: string;
  nombre: string;
  ficha_extendida?: unknown;
  seguro_privado?: unknown;
} & FilaEmbarque;

type Props = {
  barco: BarcoFicha;
  onSaved?: () => void;
};

const CAMPO =
  "w-full rounded-xl border border-white/15 bg-[#0b1120] px-3 py-2 text-sm text-white outline-none transition focus:border-lux-turquoise";
const ETIQUETA = "mb-1 block text-[11px] font-bold uppercase tracking-wider text-sky-200/70";

type RutaFila = { ruta: string; millas: string; litros: string };

const textoDe = (valor: number | null): string => (valor === null ? "" : String(valor));

export default function FichaBarcoPanel({ barco, onSaved }: Props) {
  const [ficha] = useState(() => normalizarFichaExtendida(barco.ficha_extendida));
  const [seguro] = useState(() => normalizarSeguroPrivado(barco.seguro_privado));

  const [eslora, setEslora] = useState(textoDe(ficha.eslora));
  const [manga, setManga] = useState(textoDe(ficha.manga));
  const [calado, setCalado] = useState(textoDe(ficha.calado));
  const [anio, setAnio] = useState(textoDe(ficha.anio));
  const [motor, setMotor] = useState(ficha.motor ?? "");
  const [potencia, setPotencia] = useState(ficha.potencia ?? "");
  const [velocidad, setVelocidad] = useState(textoDe(ficha.velocidad_crucero));
  const [puertoBase, setPuertoBase] = useState(ficha.puerto_base ?? "");
  const [camarotes, setCamarotes] = useState(textoDe(ficha.camarotes));
  const [amenidades, setAmenidades] = useState(listaATexto(ficha.amenidades));
  const [incluye, setIncluye] = useState(listaATexto(ficha.incluye));
  const [noIncluye, setNoIncluye] = useState(listaATexto(ficha.no_incluye));
  const [rutas, setRutas] = useState<RutaFila[]>(
    ficha.rutas_combustible.map((r) => ({
      ruta: r.ruta,
      millas: textoDe(r.millas),
      litros: textoDe(r.litros),
    }))
  );
  const [guardandoFicha, setGuardandoFicha] = useState(false);

  const [aseguradora, setAseguradora] = useState(seguro.aseguradora ?? "");
  const [poliza, setPoliza] = useState(seguro.poliza ?? "");
  const [vencimiento, setVencimiento] = useState(seguro.vencimiento ?? "");
  const [cobertura, setCobertura] = useState(seguro.cobertura ?? "");
  const [telefono, setTelefono] = useState(seguro.telefono_asistencia ?? "");
  const [notas, setNotas] = useState(seguro.notas ?? "");
  const [guardandoSeguro, setGuardandoSeguro] = useState(false);

  const [embarque] = useState(() => normalizarPuntoEmbarque(barco));
  const [embarqueDireccion, setEmbarqueDireccion] = useState(embarque.direccion ?? "");
  const [embarqueLat, setEmbarqueLat] = useState(textoDe(embarque.lat));
  const [embarqueLng, setEmbarqueLng] = useState(textoDe(embarque.lng));
  const [embarqueMapsUrl, setEmbarqueMapsUrl] = useState(embarque.maps_url ?? "");
  const [guardandoEmbarque, setGuardandoEmbarque] = useState(false);

  // Vista previa del mapa con lo que hay escrito ahora mismo (aún sin guardar).
  const embarquePrevio = normalizarPuntoEmbarque({
    embarque_direccion: embarqueDireccion,
    embarque_lat: embarqueLat,
    embarque_lng: embarqueLng,
    embarque_maps_url: embarqueMapsUrl,
  });
  const mapaPrevio = urlMapaEmbed(embarquePrevio);
  const enlacePrevio = urlMapaAbrir(embarquePrevio);

  const actualizarRuta = (indice: number, campo: keyof RutaFila, valor: string) =>
    setRutas((prev) => prev.map((fila, i) => (i === indice ? { ...fila, [campo]: valor } : fila)));

  const anadirSugerencia = (texto: string) => {
    const actuales = textoALista(amenidades);
    if (actuales.some((a) => a.toLowerCase() === texto.toLowerCase())) return;
    setAmenidades(listaATexto([...actuales, texto]));
  };

  const handleGuardarFicha = async () => {
    setGuardandoFicha(true);
    const resultado = await guardarFichaBarco({
      barcoId: barco.id,
      eslora,
      manga,
      calado,
      anio,
      motor,
      potencia,
      velocidadCrucero: velocidad,
      puertoBase,
      amenidades,
      incluye,
      noIncluye,
      camarotes,
      rutasCombustible: rutas
        .filter((fila) => fila.ruta.trim() !== "")
        .map((fila) => ({ ruta: fila.ruta, millas: fila.millas, litros: fila.litros })),
    });
    setGuardandoFicha(false);

    if (!resultado.ok) {
      toast.error(resultado.error);
      return;
    }
    toast.success("Ficha técnica guardada");
    onSaved?.();
  };

  const handleGuardarSeguro = async () => {
    setGuardandoSeguro(true);
    const resultado = await guardarSeguroPrivado({
      barcoId: barco.id,
      aseguradora,
      poliza,
      vencimiento,
      cobertura,
      telefonoAsistencia: telefono,
      notas,
    });
    setGuardandoSeguro(false);

    if (!resultado.ok) {
      toast.error(resultado.error);
      return;
    }
    toast.success("Seguro privado guardado");
    onSaved?.();
  };

  const handleGuardarEmbarque = async () => {
    setGuardandoEmbarque(true);
    const resultado = await guardarPuntoEmbarque({
      barcoId: barco.id,
      direccion: embarqueDireccion,
      lat: embarqueLat,
      lng: embarqueLng,
      mapsUrl: embarqueMapsUrl,
    });
    setGuardandoEmbarque(false);

    if (!resultado.ok) {
      toast.error(resultado.error);
      return;
    }
    toast.success("Punto de embarque guardado");
    onSaved?.();
  };

  return (
    <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
      <details data-seccion-tour="ficha-tecnica" className="group rounded-xl border border-white/10 bg-white/5 p-3">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-white">
          <span className="inline-flex min-w-0 items-center gap-2">
            <Wrench size={15} className="shrink-0 text-lux-turquoise" />
            <span className="truncate">Ficha técnica y rutas de combustible</span>
          </span>
          <ChevronDown size={16} className="shrink-0 text-slate-400 transition group-open:rotate-180" />
        </summary>

        <div className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className={ETIQUETA} htmlFor={`ficha-eslora-${barco.id}`}>Eslora (m)</label>
              <input id={`ficha-eslora-${barco.id}`} type="number" min="0" step="0.1" value={eslora} onChange={(e) => setEslora(e.target.value)} className={CAMPO} />
            </div>
            <div>
              <label className={ETIQUETA} htmlFor={`ficha-manga-${barco.id}`}>Manga (m)</label>
              <input id={`ficha-manga-${barco.id}`} type="number" min="0" step="0.1" value={manga} onChange={(e) => setManga(e.target.value)} className={CAMPO} />
            </div>
            <div>
              <label className={ETIQUETA} htmlFor={`ficha-calado-${barco.id}`}>Calado (m)</label>
              <input id={`ficha-calado-${barco.id}`} type="number" min="0" step="0.1" value={calado} onChange={(e) => setCalado(e.target.value)} className={CAMPO} />
            </div>
            <div>
              <label className={ETIQUETA} htmlFor={`ficha-anio-${barco.id}`}>Año</label>
              <input id={`ficha-anio-${barco.id}`} type="number" min="1900" max="2100" step="1" value={anio} onChange={(e) => setAnio(e.target.value)} className={CAMPO} />
            </div>
            <div>
              <label className={ETIQUETA} htmlFor={`ficha-motor-${barco.id}`}>Motor</label>
              <input id={`ficha-motor-${barco.id}`} type="text" value={motor} onChange={(e) => setMotor(e.target.value)} placeholder="Volvo Penta D6" className={CAMPO} />
            </div>
            <div>
              <label className={ETIQUETA} htmlFor={`ficha-potencia-${barco.id}`}>Potencia</label>
              <input id={`ficha-potencia-${barco.id}`} type="text" value={potencia} onChange={(e) => setPotencia(e.target.value)} placeholder="2 × 370 CV" className={CAMPO} />
            </div>
            <div>
              <label className={ETIQUETA} htmlFor={`ficha-velocidad-${barco.id}`}>Velocidad crucero (nudos)</label>
              <input id={`ficha-velocidad-${barco.id}`} type="number" min="0" max="80" step="0.5" value={velocidad} onChange={(e) => setVelocidad(e.target.value)} className={CAMPO} />
            </div>
            <div>
              <label className={ETIQUETA} htmlFor={`ficha-camarotes-${barco.id}`}>Camarotes</label>
              <input id={`ficha-camarotes-${barco.id}`} type="number" min="0" max="30" step="1" value={camarotes} onChange={(e) => setCamarotes(e.target.value)} className={CAMPO} />
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <label className={ETIQUETA} htmlFor={`ficha-puerto-${barco.id}`}>Puerto base</label>
              <input id={`ficha-puerto-${barco.id}`} type="text" value={puertoBase} onChange={(e) => setPuertoBase(e.target.value)} placeholder="Marina Ibiza" className={CAMPO} />
            </div>
          </div>

          <div>
            <label className={ETIQUETA} htmlFor={`ficha-amenidades-${barco.id}`}>Amenidades (separadas por comas)</label>
            <textarea id={`ficha-amenidades-${barco.id}`} rows={2} value={amenidades} onChange={(e) => setAmenidades(e.target.value)} className={CAMPO} />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {AMENIDADES_SUGERIDAS.map((sugerida) => (
                <button
                  key={sugerida}
                  type="button"
                  onClick={() => anadirSugerencia(sugerida)}
                  className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-sky-100/80 transition hover:border-lux-turquoise hover:text-white"
                >
                  + {sugerida}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={ETIQUETA} htmlFor={`ficha-incluye-${barco.id}`}>Incluye (separado por comas)</label>
              <textarea id={`ficha-incluye-${barco.id}`} rows={2} value={incluye} onChange={(e) => setIncluye(e.target.value)} placeholder="Capitán, combustible, bebidas" className={CAMPO} />
            </div>
            <div>
              <label className={ETIQUETA} htmlFor={`ficha-no-incluye-${barco.id}`}>No incluye (separado por comas)</label>
              <textarea id={`ficha-no-incluye-${barco.id}`} rows={2} value={noIncluye} onChange={(e) => setNoIncluye(e.target.value)} placeholder="IVA 21 %, propinas" className={CAMPO} />
            </div>
          </div>

          <div data-seccion-tour="rutas-combustible" className="rounded-xl border border-white/10 bg-white/5 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-white">Rutas de combustible</p>
                <p className="text-[11px] text-slate-400">
                  Distancia y consumo estimado de cada ruta típica (p. ej. «Ibiza →
                  Formentera»). Salen en el modal de detalle del calendario.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRutas((prev) => [...prev, { ruta: "", millas: "", litros: "" }])}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
              >
                <Plus size={13} /> Añadir ruta
              </button>
            </div>

            {rutas.length === 0 ? (
              <p className="mt-3 text-xs italic text-slate-500">
                Sin rutas definidas todavía.
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {rutas.map((fila, indice) => (
                  <div key={indice} className="grid gap-2 sm:grid-cols-[1fr_120px_120px_44px]">
                    <input
                      type="text"
                      aria-label={`Ruta ${indice + 1}`}
                      value={fila.ruta}
                      onChange={(e) => actualizarRuta(indice, "ruta", e.target.value)}
                      placeholder="Ibiza → Formentera"
                      className={CAMPO}
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      aria-label={`Millas de la ruta ${indice + 1}`}
                      value={fila.millas}
                      onChange={(e) => actualizarRuta(indice, "millas", e.target.value)}
                      placeholder="Millas"
                      className={CAMPO}
                    />
                    <input
                      type="number"
                      min="0"
                      step="1"
                      aria-label={`Litros de la ruta ${indice + 1}`}
                      value={fila.litros}
                      onChange={(e) => actualizarRuta(indice, "litros", e.target.value)}
                      placeholder="Litros"
                      className={CAMPO}
                    />
                    <button
                      type="button"
                      onClick={() => setRutas((prev) => prev.filter((_, i) => i !== indice))}
                      className="inline-flex items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 text-red-300 transition hover:bg-red-500/20"
                      aria-label={`Quitar ruta ${indice + 1}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleGuardarFicha()}
              disabled={guardandoFicha}
              className="btn-lux inline-flex items-center gap-2 text-xs disabled:opacity-50"
            >
              {guardandoFicha ? (
                <LoaderCircle size={14} className="animate-spin" />
              ) : (
                <Save size={14} />
              )}
              {guardandoFicha ? "Guardando..." : "Guardar ficha técnica"}
            </button>
          </div>
        </div>
      </details>

      <details data-seccion-tour="seguro-privado" className="group rounded-xl border border-white/10 bg-white/5 p-3">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-white">
          <span className="inline-flex min-w-0 items-center gap-2">
            <ShieldCheck size={15} className="shrink-0 text-lux-champagne" />
            <span className="truncate">Seguro (privado)</span>
            <span className="rounded-full border border-amber-400/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
              Solo armador
            </span>
          </span>
          <ChevronDown size={16} className="shrink-0 text-slate-400 transition group-open:rotate-180" />
        </summary>

        <div className="mt-4 space-y-4">
          <p className="text-[11px] leading-snug text-slate-400">
            Dato interno del armador: no se muestra al cliente ni a las agencias. Se usa
            para saber qué póliza cubre cada barco y a quién llamar ante una incidencia.
          </p>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className={ETIQUETA} htmlFor={`seguro-aseguradora-${barco.id}`}>Aseguradora</label>
              <input
                id={`seguro-aseguradora-${barco.id}`}
                type="text"
                value={aseguradora}
                onChange={(e) => setAseguradora(e.target.value)}
                placeholder="Mapfre, Allianz..."
                className={CAMPO}
              />
            </div>
            <div>
              <label className={ETIQUETA} htmlFor={`seguro-poliza-${barco.id}`}>Póliza</label>
              <input
                id={`seguro-poliza-${barco.id}`}
                type="text"
                value={poliza}
                onChange={(e) => setPoliza(e.target.value)}
                className={CAMPO}
              />
            </div>
            <div>
              <label className={ETIQUETA} htmlFor={`seguro-vencimiento-${barco.id}`}>Vencimiento</label>
              <input
                id={`seguro-vencimiento-${barco.id}`}
                type="date"
                value={vencimiento}
                onChange={(e) => setVencimiento(e.target.value)}
                className={CAMPO}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={ETIQUETA} htmlFor={`seguro-telefono-${barco.id}`}>Teléfono de asistencia</label>
              <input
                id={`seguro-telefono-${barco.id}`}
                type="text"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                placeholder="+34 600 000 000"
                className={CAMPO}
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <label className={ETIQUETA} htmlFor={`seguro-cobertura-${barco.id}`}>Cobertura</label>
              <input
                id={`seguro-cobertura-${barco.id}`}
                type="text"
                value={cobertura}
                onChange={(e) => setCobertura(e.target.value)}
                placeholder="RC 6 M €, casco, tripulación..."
                className={CAMPO}
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <label className={ETIQUETA} htmlFor={`seguro-notas-${barco.id}`}>Notas</label>
              <textarea
                id={`seguro-notas-${barco.id}`}
                rows={3}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                className={CAMPO}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleGuardarSeguro()}
              disabled={guardandoSeguro}
              className="btn-lux inline-flex items-center gap-2 text-xs disabled:opacity-50"
            >
              {guardandoSeguro ? (
                <LoaderCircle size={14} className="animate-spin" />
              ) : (
                <Save size={14} />
              )}
              {guardandoSeguro ? "Guardando..." : "Guardar seguro privado"}
            </button>
          </div>
        </div>
      </details>

      <details data-seccion-tour="punto-embarque" className="group rounded-xl border border-white/10 bg-white/5 p-3">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-white">
          <span className="inline-flex min-w-0 items-center gap-2">
            <MapPin size={15} className="shrink-0 text-lux-turquoise" />
            <span className="truncate">Punto de embarque</span>
          </span>
          <ChevronDown size={16} className="shrink-0 text-slate-400 transition group-open:rotate-180" />
        </summary>

        <div className="mt-4 space-y-4">
          <p className="text-[11px] leading-snug text-slate-400">
            Se muestra al cliente en su pase QR con el mapa y el botón «Abrir en Google Maps». Con las
            coordenadas rellenas el mapa se centra ahí; si las dejas vacías se busca por la dirección.
          </p>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2 lg:col-span-4">
              <label className={ETIQUETA} htmlFor={`embarque-direccion-${barco.id}`}>Dirección</label>
              <input
                id={`embarque-direccion-${barco.id}`}
                type="text"
                value={embarqueDireccion}
                onChange={(e) => setEmbarqueDireccion(e.target.value)}
                placeholder="Club Nàutic Sant Antoni, Passeig de la Badia, 07820…"
                className={CAMPO}
              />
            </div>
            <div>
              <label className={ETIQUETA} htmlFor={`embarque-lat-${barco.id}`}>Latitud</label>
              <input
                id={`embarque-lat-${barco.id}`}
                type="number"
                step="0.000001"
                value={embarqueLat}
                onChange={(e) => setEmbarqueLat(e.target.value)}
                placeholder="38.978441"
                className={CAMPO}
              />
            </div>
            <div>
              <label className={ETIQUETA} htmlFor={`embarque-lng-${barco.id}`}>Longitud</label>
              <input
                id={`embarque-lng-${barco.id}`}
                type="number"
                step="0.000001"
                value={embarqueLng}
                onChange={(e) => setEmbarqueLng(e.target.value)}
                placeholder="1.3018617"
                className={CAMPO}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={ETIQUETA} htmlFor={`embarque-maps-${barco.id}`}>Enlace de Google Maps</label>
              <input
                id={`embarque-maps-${barco.id}`}
                type="url"
                value={embarqueMapsUrl}
                onChange={(e) => setEmbarqueMapsUrl(e.target.value)}
                placeholder="https://goo.gl/maps/…"
                className={CAMPO}
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              {mapaPrevio ? (
                <iframe
                  data-seccion-tour="mapa-embarque"
                  title={`Mapa del punto de embarque de ${barco.nombre}`}
                  src={mapaPrevio}
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  className="h-52 w-full rounded-xl border border-white/10"
                />
              ) : (
                <p className="rounded-xl border border-dashed border-white/15 px-3 py-6 text-center text-[11px] text-slate-400">
                  Escribe una dirección o unas coordenadas para ver el mapa.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleGuardarEmbarque()}
              disabled={guardandoEmbarque}
              className="btn-lux inline-flex items-center gap-2 text-xs disabled:opacity-50"
            >
              {guardandoEmbarque ? (
                <LoaderCircle size={14} className="animate-spin" />
              ) : (
                <Save size={14} />
              )}
              {guardandoEmbarque ? "Guardando..." : "Guardar punto de embarque"}
            </button>
            {enlacePrevio && (
              <a
                href={enlacePrevio}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
              >
                <MapPin size={14} />
                Abrir en Google Maps
              </a>
            )}
          </div>
        </div>
      </details>
    </div>
  );
}
