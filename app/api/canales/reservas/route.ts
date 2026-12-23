import { createAdminClient } from '@/utils/supabase-admin';
import { autenticarApiKeyCanales } from '@/utils/canales-externos';
import { aplicarReservaExternaWebhook, reservaExternaWebhookSchema } from '@/utils/canales-sincronizacion';
import { limitar, obtenerIp } from '@/utils/rate-limit';

/**
 * POST /api/canales/reservas (THE TRIBE Bloque E, 0042; TBC 0050).
 * Webhook autenticado por API key (Bearer o x-api-key) para que Click&Boat,
 * Viator, IMA Club o un tercero notifiquen una reserva, una retención temporal
 * o su cancelación sin esperar al feed `.ics`:
 * - `estado: "tbc"` bloquea las franjas como TBC con `expira_el` (ISO opcional;
 *   por defecto `config_armador.minutos_tbc` o 4320 min = 72 h).
 * - `estado: "confirmada"` promueve el TBC a reserva confirmada (sin expiración).
 * - `estado: "cancelada"` libera las franjas bloqueadas.
 * - 0053: si el TBC trae `clave_franja` e `importe > 0` se crea (o reutiliza) la
 *   propuesta enlazada y la respuesta incluye `checkout_url`
 *   (`<SITE_URL>/client/<propuestaId>`) para que el cliente pague en línea con
 *   la moneda `moneda` (EUR/USD/GBP; Stripe cobra en minúsculas).
 * - 0054: acepta `pasajeros`, `experiencia` y `extras_ids` (UUID de extras de
 *   pago de la empresa) y recalcula en servidor el total oficial desde `tarifas`
 *   + `extras`; si no hay tarifa para esa franja/fecha se mantiene `importe`
 *   como respaldo. La respuesta desglosa `importe`, `importe_base`,
 *   `importe_extras`, `fuente_precio`, `moneda`, `pasajeros` y `experiencia`.
 * Un TBC vencido se libera solo (job pg_cron `liberar-tbc-externas-cada-minuto`).
 * Respuestas: 201 alta/confirmación/TBC, 200 cancelación, 400 datos inválidos
 * (fechas, clave_franja, expira_el en pasado), 409 franja ocupada por una
 * reserva real o TBC de agencia, 422 esquema, 401 API key, 429 rate limit.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (cuerpo: unknown, estado = 200) =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

export async function POST(req: Request): Promise<Response> {
  const gate = limitar(`canales-reservas:${obtenerIp(req.headers)}`, 120, 60_000);
  if (!gate.permitido) return json({ error: 'Demasiadas solicitudes. Inténtalo en unos minutos.' }, 429);

  const admin = createAdminClient();
  const auth = await autenticarApiKeyCanales(admin, req.headers);
  if (!auth) return json({ error: 'API key no válida o revocada.' }, 401);

  let cuerpo: unknown;
  try {
    cuerpo = await req.json();
  } catch {
    return json({ error: 'El cuerpo debe ser JSON válido.' }, 400);
  }

  const parsed = reservaExternaWebhookSchema.safeParse(cuerpo);
  if (!parsed.success) {
    const detalle = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'cuerpo'}: ${issue.message}`)
      .join(' · ');
    return json({ error: detalle }, 422);
  }

  const resultado = await aplicarReservaExternaWebhook(admin, auth.empresaId, parsed.data);
  if (!resultado.ok) return json({ error: resultado.error }, resultado.estadoHttp);
  return json({ ok: true, reserva: resultado.data }, resultado.data.estado === 'cancelada' ? 200 : 201);
}
