import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/utils/server';
import { obtenerContextoSesionLectura } from '@/utils/sesion-servidor';
import { esTripulacion, tieneTipo } from '@/utils/sesion';
import { traducir } from '@/utils/i18n';
import ResumenDashboard, { type Kpi, type SalidaProxima } from './ResumenDashboard';
import HeroNautico, { type AccesoRapido } from './components/HeroNautico';

/**
 * Dashboard de inicio (v3 §3.2 y §3.3).
 *
 * - La tripulación (capitán/marinero) se redirige a su vista: nunca ve ingresos.
 * - El armador ve su flota, sus salidas y lo que debe liquidar.
 * - La agencia ve sus leads, propuestas en TBC, reservas y lo que debe cobrar.
 * Todo se calcula en el servidor con el cliente RLS del usuario.
 */

export const dynamic = 'force-dynamic';

const euros = (valor: number) =>
  new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(valor);

function hoyMadrid(): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(new Date());
}

function etiquetaTipos(tipos: string[]): string {
  const etiquetas: Record<string, string> = {
    agencia: 'Agencia',
    armador: 'Armador',
    proveedor_servicios: 'Proveedor de servicios',
  };
  return tipos.map((tipo) => etiquetas[tipo] ?? tipo).join(' · ') || 'Empresa';
}

export default async function DashboardPage() {
  const contexto = await obtenerContextoSesionLectura();
  if (!contexto) redirect('/login');

  const empresa = contexto.empresaActiva;
  // La tripulación (por puesto o por rol global) solo ve su vista capitán.
  if (empresa && esTripulacion(empresa.puesto)) redirect('/dashboard/capitan');
  if (contexto.rol === 'capitan') redirect('/dashboard/capitan');

  if (!empresa) {
    return (
      <div className="card-luxury mx-auto max-w-lg p-8 text-center">
        <h1 className="font-display text-2xl font-semibold text-lux-ink">Sin empresa activa</h1>
        <p className="mt-2 text-sm text-slate-600">
          Tu usuario no tiene una membresía activa. Pide acceso a la empresa o revisa la
          configuración de tu cuenta.
        </p>
        <Link
          href="/dashboard/config"
          className="mt-5 inline-flex rounded-xl bg-gradient-to-r from-lux-sea to-lux-turquoise px-4 py-2.5 text-sm font-semibold text-white shadow-[var(--shadow-glow-sea)] transition-transform hover:-translate-y-0.5"
        >
          Ir a configuración
        </Link>
      </div>
    );
  }

  const supabase = await createClient();
  const empresaId = empresa.empresaId;
  const hoy = hoyMadrid();

  // Próximas salidas visibles para la empresa activa (RLS aplica). Se lanza ya
  // para que viaje en paralelo con los bloques de KPI y no sume una ronda extra.
  const proximasPromise = supabase
    .from('reservas')
    .select('id, fecha, clave_franja, status, barco_id, cliente_id')
    .gte('fecha', hoy)
    .neq('status', 'cancelada')
    .order('fecha', { ascending: true })
    .limit(6);

  const esArmador = tieneTipo(empresa, 'armador');
  const esAgencia = tieneTipo(empresa, 'agencia');
  const esProveedor = tieneTipo(empresa, 'proveedor_servicios');
  const idioma = contexto.idioma;
  /** Tarjeta CRM destacada en el inicio (0047): agencias y admin de plataforma. */
  const mostrarCrm = esAgencia || contexto.esAdminPlataforma;

  // Contadores del CRM (se rellenan en el bloque de agencia).
  let leadsActivos = 0;
  let clientesCrm = 0;

  const kpis: Kpi[] = [];
  let accion = { href: '/dashboard/reservations', label: 'Ver reservas' };

  if (esArmador) {
    const [{ data: barcos }, { data: comisiones }] = await Promise.all([
      supabase.from('barcos').select('id, activo').eq('empresa_id', empresaId),
      supabase
        .from('comisiones')
        .select('commission_amount')
        .eq('owner_id', empresaId)
        .in('estado', ['pendiente', 'pagada_armador']),
    ]);

    const barcoIds = (barcos ?? []).map((barco) => barco.id);
    const activos = (barcos ?? []).filter((barco) => barco.activo !== false).length;

    const { data: reservasFlota } = barcoIds.length
      ? await supabase
          .from('reservas')
          .select('id, fecha, status')
          .in('barco_id', barcoIds)
          .neq('status', 'cancelada')
          // 0051: el KPI cuenta reservas vivas; las históricas importadas del PDF no suman.
          .eq('es_historica', false)
      : { data: [] };

    const salidasHoy = (reservasFlota ?? []).filter((reserva) => reserva.fecha === hoy).length;

    const pendienteLiquidar = (comisiones ?? []).reduce(
      (total, comision) => total + Number(comision.commission_amount ?? 0),
      0
    );

    kpis.push(
      {
        clave: 'barcos',
        titulo: 'Barcos activos',
        valor: String(activos),
        detalle: `${barcos?.length ?? 0} en tu flota`,
      },
      {
        clave: 'reservas',
        titulo: 'Reservas de tu flota',
        valor: String(reservasFlota?.length ?? 0),
        detalle: 'Sin cancelaciones',
      },
      { clave: 'salidas', titulo: 'Salidas hoy', valor: String(salidasHoy), detalle: hoy },
      {
        clave: 'comisiones',
        titulo: 'Comisiones a liquidar',
        valor: euros(pendienteLiquidar),
        detalle: 'Pagas a la agencia',
      }
    );

    accion = { href: '/dashboard/operacion', label: 'Ir a operación' };
  }

  // Una empresa puede ser agencia y armador a la vez (v3 §3.1): se suman ambos
  // bloques de KPI en lugar de elegir uno solo.
  if (esAgencia) {
    const [
      { data: leads },
      { data: clientesAgencia },
      { data: tbc },
      { data: propuestas },
      { data: comisiones },
    ] = await Promise.all([
      supabase.from('leads').select('id, status').eq('agencia_id', empresaId),
      supabase.from('clientes').select('id').eq('agencia_propietaria_id', empresaId),
      supabase
        .from('disponibilidad')
        .select('id')
        .eq('estado', 'tbc')
        .eq('agencia_reservada_id', empresaId)
        .gt('expires_at', new Date().toISOString()),
      supabase.from('propuestas').select('id').eq('agencia_id', empresaId),
      supabase
        .from('comisiones')
        .select('commission_amount')
        .eq('agency_id', empresaId)
        .in('estado', ['pendiente', 'pagada_armador']),
    ]);

    leadsActivos = (leads ?? []).filter((lead) => {
      const estado = (lead.status ?? '').toLowerCase();
      return !['convertido', 'perdido', 'cerrado'].includes(estado);
    }).length;

    clientesCrm = clientesAgencia?.length ?? 0;

    const propuestaIds = (propuestas ?? []).map((propuesta) => propuesta.id);

    const { data: reservasAgencia } = propuestaIds.length
      ? await supabase.from('reservas').select('id, status').in('proposal_id', propuestaIds)
      : { data: [] };

    const confirmadas = (reservasAgencia ?? []).filter((reserva) =>
      ['confirmada', 'en_curso', 'completada'].includes(reserva.status ?? '')
    ).length;

    const porCobrar = (comisiones ?? []).reduce(
      (total, comision) => total + Number(comision.commission_amount ?? 0),
      0
    );

    kpis.push(
      {
        clave: 'leads',
        titulo: 'Leads activos',
        valor: String(leadsActivos),
        detalle: 'En seguimiento comercial',
      },
      {
        clave: 'tbc',
        titulo: 'Franjas en TBC',
        valor: String(tbc?.length ?? 0),
        detalle: 'Retenidas para tus propuestas',
      },
      {
        clave: 'confirmadas',
        titulo: 'Reservas confirmadas',
        valor: String(confirmadas),
        detalle: 'Pagadas o en curso',
      },
      {
        clave: 'cobros',
        titulo: 'Comisiones por cobrar',
        valor: euros(porCobrar),
        detalle: 'Te las paga el armador',
      }
    );

    accion = { href: '/dashboard/proposals', label: 'Nueva propuesta' };
  }

  if (!esArmador && !esAgencia && esProveedor) {
    const { data: extras } = await supabase
      .from('extras')
      .select('id, is_active')
      .eq('empresa_proveedora_id', empresaId);

    const extraIds = (extras ?? []).map((extra) => extra.id);
    const extrasActivos = (extras ?? []).filter((extra) => extra.is_active !== false).length;

    const { data: lineas } = extraIds.length
      ? await supabase
          .from('lineas_reserva')
          .select('importe')
          .eq('tipo', 'extra')
          .in('referencia_id', extraIds)
      : { data: [] };

    const ingresos = (lineas ?? []).reduce(
      (total, linea) => total + Number(linea.importe ?? 0),
      0
    );

    kpis.push(
      {
        clave: 'extras',
        titulo: 'Extras activos',
        valor: String(extrasActivos),
        detalle: `${extras?.length ?? 0} publicados`,
      },
      {
        clave: 'servicios',
        titulo: 'Servicios contratados',
        valor: String(lineas?.length ?? 0),
        detalle: 'Líneas de reserva con tus extras',
      },
      {
        clave: 'comisiones',
        titulo: 'Facturación por extras',
        valor: euros(ingresos),
        detalle: 'Antes de la comisión de plataforma',
      }
    );

    accion = { href: '/dashboard/extras', label: 'Gestionar extras' };
  }

  // Próximas salidas visibles para la empresa activa (RLS aplica)
  const { data: proximas } = await proximasPromise;

  const barcoIdsProx = Array.from(
    new Set((proximas ?? []).map((r) => r.barco_id).filter((id): id is string => Boolean(id)))
  );

  // El titular solo se muestra a la agencia dueña del cliente (v3 §3.3).
  const clienteIds = esAgencia
    ? Array.from(
        new Set((proximas ?? []).map((r) => r.cliente_id).filter((id): id is string => Boolean(id)))
      )
    : [];

  const [{ data: barcosProx }, { data: clientesProx }] = await Promise.all([
    barcoIdsProx.length
      ? supabase.from('barcos').select('id, nombre').in('id', barcoIdsProx)
      : Promise.resolve({ data: [] as { id: string; nombre: string }[] }),
    clienteIds.length
      ? supabase.from('clientes').select('id, nombre, apellidos').in('id', clienteIds)
      : Promise.resolve({
          data: [] as { id: string; nombre: string; apellidos: string | null }[],
        }),
  ]);

  const titulares = new Map<string, string>();
  (clientesProx ?? []).forEach((cliente) =>
    titulares.set(cliente.id, [cliente.nombre, cliente.apellidos].filter(Boolean).join(' '))
  );

  const salidas: SalidaProxima[] = (proximas ?? []).map((reserva) => ({
    id: reserva.id,
    fecha: reserva.fecha,
    claveFranja: reserva.clave_franja,
    estado: reserva.status ?? 'pendiente_pago',
    barco: barcosProx?.find((barco) => barco.id === reserva.barco_id)?.nombre ?? null,
    titular: esAgencia && reserva.cliente_id ? titulares.get(reserva.cliente_id) ?? null : null,
  }));

  // Accesos rápidos iluminados del hero, según el tipo de empresa activa.
  const accesos: AccesoRapido[] = [];
  if (esArmador) {
    accesos.push(
      { href: '/dashboard/boats', label: 'Flota', clave: 'flota' },
      { href: '/dashboard/rates', label: 'Tarifas', clave: 'tarifas' },
      { href: '/dashboard/operacion', label: 'Operación', clave: 'operacion' }
    );
  }
  if (esAgencia) {
    accesos.push(
      { href: '/dashboard/proposals', label: 'Propuestas', clave: 'propuestas' },
      { href: '/dashboard/leads', label: 'Leads', clave: 'leads' },
      { href: '/dashboard/clients', label: 'Clientes', clave: 'clientes' }
    );
  }
  if (esProveedor) {
    accesos.push({ href: '/dashboard/extras', label: 'Mis extras', clave: 'extras' });
  }
  accesos.push({ href: '/dashboard/reservations', label: 'Reservas', clave: 'reservas' });
  if (contexto.esAdminPlataforma) {
    accesos.push({ href: '/dashboard/admin', label: 'Administración', clave: 'admin' });
  }

  return (
    <div className="space-y-6">
      <HeroNautico
        nombre={contexto.nombre}
        empresaNombre={empresa.empresaNombre}
        tipoEtiqueta={etiquetaTipos(empresa.tipos)}
        puesto={empresa.puesto}
        accesos={accesos.slice(0, 5)}
        accion={accion}
      />

      {mostrarCrm && (
        <section
          data-seccion-tour="inicio-crm"
          className="card-luxury card-luxury-hover relative overflow-hidden p-5 md:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1 basis-64">
              <p className="lux-eyebrow">CRM</p>
              <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight text-lux-ink md:text-3xl">
                {traducir(idioma, 'inicio.crm-titulo')}
              </h2>
              <p className="mt-2 max-w-2xl text-sm text-slate-600">
                {traducir(idioma, 'inicio.crm-subtitulo')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/dashboard/leads"
                className="group inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-lux-sea to-lux-turquoise px-4 py-2.5 text-sm font-semibold text-white shadow-[var(--shadow-glow-sea)] transition-all hover:-translate-y-0.5"
              >
                {traducir(idioma, 'inicio.crm-leads-cta')}
              </Link>
              <Link
                href="/dashboard/clients"
                className="inline-flex items-center gap-2 rounded-xl border border-lux-sea/25 bg-lux-sea/5 px-4 py-2.5 text-sm font-semibold text-lux-sea transition-all hover:-translate-y-0.5 hover:bg-lux-sea/10"
              >
                {traducir(idioma, 'inicio.crm-clientes-cta')}
              </Link>
            </div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-lux-sea/20 bg-lux-sea/5 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-lux-sea">
                {traducir(idioma, 'inicio.crm-leads')}
              </p>
              <p className="mt-1 font-display text-3xl font-semibold text-lux-ink">{leadsActivos}</p>
            </div>
            <div className="rounded-2xl border border-lux-turquoise/25 bg-lux-turquoise/5 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-lux-sea">
                {traducir(idioma, 'inicio.crm-clientes')}
              </p>
              <p className="mt-1 font-display text-3xl font-semibold text-lux-ink">{clientesCrm}</p>
            </div>
          </div>
        </section>
      )}

      <ResumenDashboard
        hero={false}
        nombre={contexto.nombre}
        empresaNombre={empresa.empresaNombre}
        tipoEtiqueta={etiquetaTipos(empresa.tipos)}
        puesto={empresa.puesto}
        kpis={kpis}
        salidas={salidas}
        accion={accion}
      />
    </div>
  );
}
