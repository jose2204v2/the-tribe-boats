import { redirect } from 'next/navigation';
import { createAdminClient } from '@/utils/supabase-admin';
import { obtenerContextoSesionLectura } from '@/utils/sesion-servidor';
import PanelAdmin, {
  type AcuerdoAdmin,
  type AuditorioAdmin,
  type ConfigAdmin,
  type EmpresaAdmin,
  type EventoArm,
} from './PanelAdmin';
import type { DepositoBrokerAdmin } from './DepositosBrokerAdmin';

export const dynamic = 'force-dynamic';

/**
 * Panel de administración de la plataforma (Fase 4, v3 §3.1–§3.3 y §4 #1–#5).
 *
 * Server Component: lee con service role (empresas, membresías, parámetros y
 * acuerdos) después de validar que el usuario es administrador. Las mutaciones
 * van por `app/actions/admin.ts`, que vuelve a exigir el rol.
 */
export default async function AdminPage() {
  const contexto = await obtenerContextoSesionLectura();
  if (!contexto) redirect('/login');
  if (!contexto.esAdminPlataforma) redirect('/dashboard');

  const admin = createAdminClient();

  const [empresasRes, membresiasRes, usuariosRes, configArmadorRes, politicasRes, acuerdosRes, configRes, eventosRes, auditoriaRes, depositosRes] =
    await Promise.all([
      admin
        .from('empresas')
        .select(
          'id, nombre, tipos, nivel_agente, stripe_account_id, razon_social, cif, email_from, cliente_contacto_email, cliente_contacto_telefono, brand_color'
        )
        .order('nombre', { ascending: true }),
      admin.from('membresias').select('id, usuario_id, empresa_id, puesto, activo'),
      admin.from('usuarios').select('id, first_name, last_name, email'),
      admin.from('config_armador').select('empresa_id'),
      admin.from('politicas_cancelacion').select('empresa_id'),
      admin
        .from('acuerdos_agencia')
        .select('id, armador_id, agencia_id, pct_comision, base_comisionable, flota_completa')
        .order('created_at', { ascending: false }),
      admin
        .from('config_plataforma')
        .select(
          'tasa_reserva, pct_comision_extras, quien_asume_stripe, tipo_tasa_reserva, pct_tasa_reserva, exigir_stripe_agencia, stripe_cobro_directo, razon_social, nif_cif, domicilio_fiscal, email_legal, texto_aviso_legal, texto_privacidad, texto_cookies, texto_condiciones_plataforma'
        )
        .limit(1)
        .maybeSingle(),
      admin
        .from('automatizaciones_log')
        .select(
          'id, tipo_evento, entidad_tipo, entidad_id, destinatario_email, estado, detalle, ejecutado_el'
        )
        .order('ejecutado_el', { ascending: false })
        .limit(40),
      admin
        .from('registro_auditoria')
        .select('id, tabla_afectada, operacion, datos_anteriores, datos_nuevos, usuario_id, fecha')
        .order('fecha', { ascending: false })
        .limit(120),
      // Brief v1.0 (0044): depósitos que los brokers declaran desde «Cobré el depósito».
      admin
        .from('solicitudes_deposito_broker')
        .select(
          'id, empresa_id, cliente_nombre, importe, metodo, referencia, fecha_cobro, estado, saldo_recalculado, motivo_rechazo, created_at'
        )
        .order('created_at', { ascending: false })
        .limit(60),
    ]);

  const usuariosPorId = new Map(
    (usuariosRes.data ?? []).map((usuario) => [
      usuario.id,
      {
        nombre: [usuario.first_name, usuario.last_name].filter(Boolean).join(' ') || 'Sin nombre',
        email: usuario.email,
      },
    ])
  );

  const conConfigArmador = new Set((configArmadorRes.data ?? []).map((fila) => fila.empresa_id));
  const conPolitica = new Set((politicasRes.data ?? []).map((fila) => fila.empresa_id));

  const empresasBase = empresasRes.data ?? [];

  const empresas: EmpresaAdmin[] = empresasBase.map((empresa) => ({
    id: empresa.id,
    nombre: empresa.nombre,
    tipos: empresa.tipos ?? [],
    nivelAgente: empresa.nivel_agente === 'vip' ? 'vip' : 'simple',
    stripeConectado: Boolean(empresa.stripe_account_id),
    razonSocial: empresa.razon_social,
    cif: empresa.cif,
    emailContacto: empresa.cliente_contacto_email ?? empresa.email_from,
    telefonoContacto: empresa.cliente_contacto_telefono,
    brandColor: empresa.brand_color,
    tieneConfigArmador: conConfigArmador.has(empresa.id),
    tienePolitica: conPolitica.has(empresa.id),
    miembros: (membresiasRes.data ?? [])
      .filter((membresia) => membresia.empresa_id === empresa.id)
      .map((membresia) => {
        const usuario = usuariosPorId.get(membresia.usuario_id);
        return {
          membresiaId: membresia.id,
          usuarioId: membresia.usuario_id,
          nombre: usuario?.nombre ?? 'Sin nombre',
          email: usuario?.email ?? null,
          puesto: membresia.puesto,
          activo: membresia.activo,
        };
      }),
  }));

  const nombrePorEmpresa = new Map(empresas.map((empresa) => [empresa.id, empresa.nombre]));

  const acuerdos: AcuerdoAdmin[] = (acuerdosRes.data ?? []).map((acuerdo) => ({
    id: acuerdo.id,
    armadorNombre: nombrePorEmpresa.get(acuerdo.armador_id) ?? 'Armador',
    agenciaNombre: nombrePorEmpresa.get(acuerdo.agencia_id) ?? 'Agencia',
    pctComision: Number(acuerdo.pct_comision ?? 0),
    baseComisionable: acuerdo.base_comisionable ?? 'solo_barco',
    flotaCompleta: Boolean(acuerdo.flota_completa),
  }));

  const config: ConfigAdmin = {
    tasaReserva: Number(configRes.data?.tasa_reserva ?? 20),
    pctComisionExtras: Number(configRes.data?.pct_comision_extras ?? 10),
    quienAsumeStripe: configRes.data?.quien_asume_stripe ?? 'empresa',
    tipoTasaReserva: configRes.data?.tipo_tasa_reserva ?? 'fijo',
    pctTasaReserva: Number(configRes.data?.pct_tasa_reserva ?? 0),
    exigirStripeAgencia: Boolean(configRes.data?.exigir_stripe_agencia ?? false),
    // Migración 0043: cobro en la cuenta maestra de la plataforma (sin Connect).
    stripeCobroDirecto: Boolean(configRes.data?.stripe_cobro_directo ?? false),
    // Fase 15: identidad fiscal y textos legales (LSSI-CE art. 10 / RGPD).
    razonSocial: configRes.data?.razon_social ?? '',
    nifCif: configRes.data?.nif_cif ?? '',
    domicilioFiscal: configRes.data?.domicilio_fiscal ?? '',
    emailLegal: configRes.data?.email_legal ?? '',
    textoAvisoLegal: configRes.data?.texto_aviso_legal ?? '',
    textoPrivacidad: configRes.data?.texto_privacidad ?? '',
    textoCookies: configRes.data?.texto_cookies ?? '',
    textoCondiciones: configRes.data?.texto_condiciones_plataforma ?? '',
  };

  const eventos: EventoArm[] = (eventosRes.data ?? []).map((evento) => ({
    id: evento.id,
    tipoEvento: evento.tipo_evento,
    entidadTipo: evento.entidad_tipo,
    entidadId: evento.entidad_id,
    destinatarioEmail: evento.destinatario_email,
    estado: evento.estado,
    ejecutadoEl: evento.ejecutado_el,
    detalle: (evento.detalle ?? {}) as Record<string, unknown>,
  }));

  const auditoria: AuditorioAdmin[] = (auditoriaRes.data ?? []).map((registro) => {
    const usuario = registro.usuario_id ? usuariosPorId.get(registro.usuario_id) : undefined;
    return {
      id: registro.id,
      tablaAfectada: registro.tabla_afectada,
      operacion: registro.operacion,
      datosAnteriores: (registro.datos_anteriores ?? null) as Record<string, unknown> | null,
      datosNuevos: (registro.datos_nuevos ?? null) as Record<string, unknown> | null,
      usuarioId: registro.usuario_id,
      usuarioNombre: usuario?.nombre ?? null,
      usuarioEmail: usuario?.email ?? null,
      fecha: registro.fecha,
    };
  });

  const depositos: DepositoBrokerAdmin[] = (depositosRes.data ?? []).map((fila) => ({
    id: fila.id,
    empresaNombre: nombrePorEmpresa.get(fila.empresa_id) ?? 'Empresa',
    clienteNombre: fila.cliente_nombre,
    importe: Number(fila.importe ?? 0),
    metodo: fila.metodo,
    referencia: fila.referencia,
    fechaCobro: fila.fecha_cobro,
    estado:
      fila.estado === 'aprobada' || fila.estado === 'rechazada'
        ? fila.estado
        : 'pendiente_verificacion_admin',
    saldoRecalculado: fila.saldo_recalculado === null ? null : Number(fila.saldo_recalculado),
    motivoRechazo: fila.motivo_rechazo,
    creadoEl: fila.created_at,
  }));

  return (
    <PanelAdmin
      empresas={empresas}
      acuerdos={acuerdos}
      config={config}
      eventos={eventos}
      auditoria={auditoria}
      depositos={depositos}
    />
  );
}
