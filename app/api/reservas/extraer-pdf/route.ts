import { createHash } from 'node:crypto';
import { obtenerContextoSesion } from '@/app/actions/sesion';
import { createClient } from '@/utils/server';
import { limitar } from '@/utils/rate-limit';
import { esModoFlotaGlobal, tieneTipo, type ContextoSesion } from '@/utils/sesion';
import { validarArchivoSeguro } from '@/utils/archivos-seguros';
import { extraerTextoPdf } from '@/utils/pdf-texto';
import {
  parsearTextoReservas,
  type BarcoImportable,
} from '@/utils/importador-reservas';

/**
 * POST /api/reservas/extraer-pdf (importador histórico, 0051).
 *
 * Recibe un `multipart/form-data` con:
 * - `archivo`: PDF del libro de reservas (2023-2026), o
 * - `texto`: reservas pegadas a mano (cuando el PDF es un escaneo).
 *
 * Devuelve `{ texto, valida, aviso, hash, archivoNombre, filas, barcos }`:
 * - `texto`  → volcado plano (editable en el revisor si el parseo falla).
 * - `valida` → `false` cuando el PDF no tiene capa de texto legible.
 * - `hash`   → SHA-256 del PDF (o del texto pegado); viaja luego en
 *              `importarReservasHistoricas` para la idempotencia
 *              (`uq_reservas_archivo_origen`).
 * - `filas`  → resultado de `parsearTextoReservas` contra la flota visible.
 * - `barcos` → flota visible (para los desplegables del revisor).
 *
 * No escribe en base de datos. Solo armador (modo flota global) o admin.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const TAMANO_MAXIMO_PDF = 25 * 1024 * 1024;
const MAX_CARACTERES_TEXTO = 200_000;

const json = (cuerpo: unknown, estado = 200) =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

/**
 * ¿Puede usar el importador? Administrador de plataforma o cualquier miembro
 * activo (`membresias`) de una empresa armadora.
 */
function puedeImportar(contexto: ContextoSesion): boolean {
  if (contexto.esAdminPlataforma) return true;
  if (esModoFlotaGlobal(contexto)) return true;
  if (tieneTipo(contexto.empresaActiva, 'armador')) return true;
  return contexto.membresias.some(
    (membresia) => membresia.activo && tieneTipo(membresia, 'armador')
  );
}

export async function POST(req: Request): Promise<Response> {
  const contexto = await obtenerContextoSesion();
  if (!contexto) return json({ error: 'Sesión no válida.' }, 401);
  if (!puedeImportar(contexto)) {
    return json(
      {
        error:
          'Solo un administrador o un miembro activo de la empresa armadora puede importar reservas históricas.',
      },
      403
    );
  }

  const gate = limitar(`reservas-extraer-pdf:${contexto.usuarioId}`, 20, 60_000);
  if (!gate.permitido) {
    return json({ error: 'Demasiadas extracciones seguidas. Espera un minuto.' }, 429);
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return json({ error: 'No se ha podido leer el formulario.' }, 400);
  }

  const supabase = await createClient();
  const { data: barcosData, error: barcosError } = await supabase
    .from('barcos')
    .select('id, nombre')
    .order('nombre', { ascending: true });
  if (barcosError) return json({ error: 'No se ha podido cargar la flota.' }, 500);
  const barcos: BarcoImportable[] = (barcosData ?? []).map((barco) => ({
    id: barco.id,
    nombre: barco.nombre,
  }));

  const archivo = form.get('archivo');
  const textoPegado = form.get('texto');

  let texto = '';
  let valida = true;
  let aviso: string | null = null;
  let hash = '';
  let archivoNombre: string | null = null;

  if (archivo && typeof archivo !== 'string') {
    const archivoPdf = archivo as File;
    const validacion = await validarArchivoSeguro(archivoPdf, {
      tiposPermitidos: ['pdf'],
      tamanoMaximo: TAMANO_MAXIMO_PDF,
    });
    if (!validacion.ok) return json({ error: validacion.error }, 400);

    const bytes = Buffer.from(await archivoPdf.arrayBuffer());
    hash = createHash('sha256').update(bytes).digest('hex');
    archivoNombre = (archivoPdf.name || 'reservas.pdf').slice(0, 160);

    const extraccion = extraerTextoPdf(bytes);
    texto = extraccion.texto;
    valida = extraccion.valida;
    aviso = extraccion.aviso;
  } else if (typeof textoPegado === 'string' && textoPegado.trim() !== '') {
    texto = textoPegado.trim().slice(0, MAX_CARACTERES_TEXTO);
    hash = createHash('sha256').update(texto, 'utf8').digest('hex');
  } else {
    return json({ error: 'Adjunta un PDF o pega el texto de las reservas.' }, 400);
  }

  const filas = valida ? parsearTextoReservas(texto, barcos) : [];
  return json({ texto, valida, aviso, hash, archivoNombre, filas, barcos });
}
