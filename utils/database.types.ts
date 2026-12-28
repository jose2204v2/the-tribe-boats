export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

/**
 * Tipos generados desde el esquema de Supabase (proyecto yxlciorjqvbsfzbhtrkm).
 * NO editar a mano: ejecutar `npm run db:types`.
 */
export type Database = {
  // Permite instanciar createClient con el tipo correcto sin parámetros extra
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      acuerdos_agencia: {
        Row: {
          id: string
          armador_id: string
          agencia_id: string
          barcos: string[] | null
          flota_completa: boolean
          pct_comision: number | null
          base_comisionable: string | null
          conceptos_excluidos: string[] | null
          created_at: string
          updated_at: string
          puede_cobrar_deposito: boolean
          condiciones_texto: string | null
          firmado_armador_el: string | null
          firmado_armador_nombre: string | null
          firmado_agencia_el: string | null
          firmado_agencia_nombre: string | null
        }
        Insert: {
          id?: string
          armador_id: string
          agencia_id: string
          barcos?: string[] | null
          flota_completa?: boolean
          pct_comision?: number | null
          base_comisionable?: string | null
          conceptos_excluidos?: string[] | null
          created_at?: string
          updated_at?: string
          puede_cobrar_deposito?: boolean
          condiciones_texto?: string | null
          firmado_armador_el?: string | null
          firmado_armador_nombre?: string | null
          firmado_agencia_el?: string | null
          firmado_agencia_nombre?: string | null
        }
        Update: {
          id?: string
          armador_id?: string
          agencia_id?: string
          barcos?: string[] | null
          flota_completa?: boolean
          pct_comision?: number | null
          base_comisionable?: string | null
          conceptos_excluidos?: string[] | null
          created_at?: string
          updated_at?: string
          puede_cobrar_deposito?: boolean
          condiciones_texto?: string | null
          firmado_armador_el?: string | null
          firmado_armador_nombre?: string | null
          firmado_agencia_el?: string | null
          firmado_agencia_nombre?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "acuerdos_agencia_agencia_id_fkey"
            columns: ["agencia_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "acuerdos_agencia_armador_id_fkey"
            columns: ["armador_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      agencia_barco_media: {
        Row: {
          id: string
          agencia_id: string
          barco_id: string
          fotos_propias: string[]
          seleccion_ordenada: string[]
          updated_at: string
        }
        Insert: {
          id?: string
          agencia_id: string
          barco_id: string
          fotos_propias?: string[]
          seleccion_ordenada?: string[]
          updated_at?: string
        }
        Update: {
          id?: string
          agencia_id?: string
          barco_id?: string
          fotos_propias?: string[]
          seleccion_ordenada?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "agencia_barco_media_agencia_id_fkey"
            columns: ["agencia_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agencia_barco_media_barco_id_fkey"
            columns: ["barco_id"]
            isOneToOne: false
            referencedRelation: "barcos"
            referencedColumns: ["id"]
          },
        ]
      }
      asignaciones: {
        Row: {
          id: string
          reserva_id: string
          usuario_id: string
          puesto: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          reserva_id: string
          usuario_id: string
          puesto?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          reserva_id?: string
          usuario_id?: string
          puesto?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "asignaciones_reserva_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: false
            referencedRelation: "reservas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asignaciones_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      automatizaciones_log: {
        Row: {
          id: string
          tipo_evento: string
          entidad_tipo: string
          entidad_id: string
          destinatario_email: string | null
          estado: string
          detalle: Json
          ejecutado_el: string
        }
        Insert: {
          id?: string
          tipo_evento: string
          entidad_tipo: string
          entidad_id: string
          destinatario_email?: string | null
          estado?: string
          detalle?: Json
          ejecutado_el?: string
        }
        Update: {
          id?: string
          tipo_evento?: string
          entidad_tipo?: string
          entidad_id?: string
          destinatario_email?: string | null
          estado?: string
          detalle?: Json
          ejecutado_el?: string
        }
        Relationships: []
      }
      barco_incluidos: {
        Row: {
          id: string
          barco_id: string
          extra_id: string
          created_at: string
        }
        Insert: {
          id?: string
          barco_id: string
          extra_id: string
          created_at?: string
        }
        Update: {
          id?: string
          barco_id?: string
          extra_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "barco_incluidos_barco_id_fkey"
            columns: ["barco_id"]
            isOneToOne: false
            referencedRelation: "barcos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barco_incluidos_extra_id_fkey"
            columns: ["extra_id"]
            isOneToOne: false
            referencedRelation: "extras"
            referencedColumns: ["id"]
          },
        ]
      }
      barco_media_agencia: {
        Row: {
          id: string
          agencia_id: string
          barco_id: string
          imagenes: string[]
          incluir_fotos_armador: boolean
          mostrar_ficha_pdf: boolean
          updated_at: string
        }
        Insert: {
          id?: string
          agencia_id: string
          barco_id: string
          imagenes?: string[]
          incluir_fotos_armador?: boolean
          mostrar_ficha_pdf?: boolean
          updated_at?: string
        }
        Update: {
          id?: string
          agencia_id?: string
          barco_id?: string
          imagenes?: string[]
          incluir_fotos_armador?: boolean
          mostrar_ficha_pdf?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "barco_media_agencia_agencia_id_fkey"
            columns: ["agencia_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barco_media_agencia_barco_id_fkey"
            columns: ["barco_id"]
            isOneToOne: false
            referencedRelation: "barcos"
            referencedColumns: ["id"]
          },
        ]
      }
      barco_historial_mecanico: {
        Row: {
          id: string
          empresa_id: string
          barco_id: string
          incidencia_id: string | null
          tipo: string
          titulo: string
          detalle: string | null
          media_urls: Json
          coste: number | null
          creado_por: string | null
          creado_el: string
        }
        Insert: {
          id?: string
          empresa_id: string
          barco_id: string
          incidencia_id?: string | null
          tipo?: string
          titulo: string
          detalle?: string | null
          media_urls?: Json
          coste?: number | null
          creado_por?: string | null
          creado_el?: string
        }
        Update: {
          id?: string
          empresa_id?: string
          barco_id?: string
          incidencia_id?: string | null
          tipo?: string
          titulo?: string
          detalle?: string | null
          media_urls?: Json
          coste?: number | null
          creado_por?: string | null
          creado_el?: string
        }
        Relationships: [
          {
            foreignKeyName: "barco_historial_mecanico_barco_id_fkey"
            columns: ["barco_id"]
            isOneToOne: false
            referencedRelation: "barcos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barco_historial_mecanico_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barco_historial_mecanico_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barco_historial_mecanico_incidencia_id_fkey"
            columns: ["incidencia_id"]
            isOneToOne: false
            referencedRelation: "incidencias"
            referencedColumns: ["id"]
          },
        ]
      }
      barco_inventario_cierre: {
        Row: {
          id: string
          empresa_id: string
          barco_id: string
          reserva_id: string | null
          fecha: string
          pasajeros: number
          items: Json
          total_a_cargar: number
          completo: boolean
          reposicion_solicitada: boolean
          reposicion_notas: string | null
          notas: string | null
          cerrado_por: string | null
          cerrado_el: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          empresa_id: string
          barco_id: string
          reserva_id?: string | null
          fecha?: string
          pasajeros?: number
          items?: Json
          total_a_cargar?: number
          completo?: boolean
          reposicion_solicitada?: boolean
          reposicion_notas?: string | null
          notas?: string | null
          cerrado_por?: string | null
          cerrado_el?: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          empresa_id?: string
          barco_id?: string
          reserva_id?: string | null
          fecha?: string
          pasajeros?: number
          items?: Json
          total_a_cargar?: number
          completo?: boolean
          reposicion_solicitada?: boolean
          reposicion_notas?: string | null
          notas?: string | null
          cerrado_por?: string | null
          cerrado_el?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "barco_inventario_cierre_barco_id_fkey"
            columns: ["barco_id"]
            isOneToOne: false
            referencedRelation: "barcos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barco_inventario_cierre_cerrado_por_fkey"
            columns: ["cerrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barco_inventario_cierre_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barco_inventario_cierre_reserva_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: false
            referencedRelation: "reservas"
            referencedColumns: ["id"]
          },
        ]
      }
      barcos: {
        Row: {
          id: string
          empresa_id: string | null
          nombre: string
          capacidad: number
          precio_base: number
          descripcion: string | null
          imagenes: string[]
          experiencias: Json
          activo: boolean | null
          created_at: string | null
          ficha_pdf_url: string | null
          modalidad_tarifa: string
          ical_token: string | null
          estado_flota: string
          estado_flota_notas: string | null
          estado_flota_desde: string
          ficha_extendida: Json
          seguro_privado: Json
          embarque_direccion: string | null
          embarque_lat: number | null
          embarque_lng: number | null
          embarque_maps_url: string | null
          es_historico: boolean
          contrato_texto: string | null
        }
        Insert: {
          id?: string
          empresa_id?: string | null
          nombre: string
          capacidad: number
          precio_base: number
          descripcion?: string | null
          imagenes?: string[]
          experiencias?: Json
          activo?: boolean | null
          created_at?: string | null
          ficha_pdf_url?: string | null
          modalidad_tarifa?: string
          ical_token?: string | null
          estado_flota?: string
          estado_flota_notas?: string | null
          estado_flota_desde?: string
          ficha_extendida?: Json
          seguro_privado?: Json
          embarque_direccion?: string | null
          embarque_lat?: number | null
          embarque_lng?: number | null
          embarque_maps_url?: string | null
          es_historico?: boolean
          contrato_texto?: string | null
        }
        Update: {
          id?: string
          empresa_id?: string | null
          nombre?: string
          capacidad?: number
          precio_base?: number
          descripcion?: string | null
          imagenes?: string[]
          experiencias?: Json
          activo?: boolean | null
          created_at?: string | null
          ficha_pdf_url?: string | null
          modalidad_tarifa?: string
          ical_token?: string | null
          estado_flota?: string
          estado_flota_notas?: string | null
          estado_flota_desde?: string
          ficha_extendida?: Json
          seguro_privado?: Json
          embarque_direccion?: string | null
          embarque_lat?: number | null
          embarque_lng?: number | null
          embarque_maps_url?: string | null
          es_historico?: boolean
          contrato_texto?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "boats_owner_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      cambios_operativos: {
        Row: {
          id: string
          reserva_id: string | null
          descripcion: string
          solicitado_por: string | null
          aprobado_por: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          reserva_id?: string | null
          descripcion: string
          solicitado_por?: string | null
          aprobado_por?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          reserva_id?: string | null
          descripcion?: string
          solicitado_por?: string | null
          aprobado_por?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cambios_operativos_aprobado_por_fkey"
            columns: ["aprobado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cambios_operativos_reserva_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: false
            referencedRelation: "reservas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cambios_operativos_solicitado_por_fkey"
            columns: ["solicitado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      canales_api_keys: {
        Row: {
          id: string
          empresa_id: string
          nombre: string
          key_prefijo: string
          key_hash: string
          activa: boolean
          ultimo_uso_el: string | null
          created_at: string
        }
        Insert: {
          id?: string
          empresa_id: string
          nombre: string
          key_prefijo: string
          key_hash: string
          activa?: boolean
          ultimo_uso_el?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          empresa_id?: string
          nombre?: string
          key_prefijo?: string
          key_hash?: string
          activa?: boolean
          ultimo_uso_el?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "canales_api_keys_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      canales_feeds_ical: {
        Row: {
          id: string
          empresa_id: string
          barco_id: string
          nombre: string
          plataforma: string
          url_ical: string
          activo: boolean
          ultima_sincronizacion_el: string | null
          ultimo_estado: string | null
          ultimo_error: string | null
          ultimo_resumen: Json
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          empresa_id: string
          barco_id: string
          nombre: string
          plataforma?: string
          url_ical: string
          activo?: boolean
          ultima_sincronizacion_el?: string | null
          ultimo_estado?: string | null
          ultimo_error?: string | null
          ultimo_resumen?: Json
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          empresa_id?: string
          barco_id?: string
          nombre?: string
          plataforma?: string
          url_ical?: string
          activo?: boolean
          ultima_sincronizacion_el?: string | null
          ultimo_estado?: string | null
          ultimo_error?: string | null
          ultimo_resumen?: Json
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "canales_feeds_ical_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "canales_feeds_ical_barco_id_fkey"
            columns: ["barco_id"]
            isOneToOne: false
            referencedRelation: "barcos"
            referencedColumns: ["id"]
          },
        ]
      }
      clientes: {
        Row: {
          id: string
          nombre: string
          apellidos: string
          email: string | null
          phone: string | null
          nationality: string | null
          documento: string | null
          consentimiento_rgpd: boolean | null
          created_at: string | null
          agencia_propietaria_id: string | null
          proveniencia: string | null
          proveniencia_detalle: string | null
          referido_por: string | null
        }
        Insert: {
          id?: string
          nombre: string
          apellidos: string
          email?: string | null
          phone?: string | null
          nationality?: string | null
          documento?: string | null
          consentimiento_rgpd?: boolean | null
          created_at?: string | null
          agencia_propietaria_id?: string | null
          proveniencia?: string | null
          proveniencia_detalle?: string | null
          referido_por?: string | null
        }
        Update: {
          id?: string
          nombre?: string
          apellidos?: string
          email?: string | null
          phone?: string | null
          nationality?: string | null
          documento?: string | null
          consentimiento_rgpd?: boolean | null
          created_at?: string | null
          agencia_propietaria_id?: string | null
          proveniencia?: string | null
          proveniencia_detalle?: string | null
          referido_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "clientes_agencia_propietaria_id_fkey"
            columns: ["agencia_propietaria_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      comisiones: {
        Row: {
          id: string
          reserva_id: string | null
          agency_id: string | null
          owner_id: string | null
          porcentaje: number | null
          base_amount: number | null
          commission_amount: number | null
          created_at: string | null
          estado: string
          pagada_el: string | null
          referencia: string | null
          pagada_por: string | null
          confirmada_el: string | null
          declarada_por_agencia: boolean
          monto_pagado: number
        }
        Insert: {
          id?: string
          reserva_id?: string | null
          agency_id?: string | null
          owner_id?: string | null
          porcentaje?: number | null
          base_amount?: number | null
          commission_amount?: number | null
          created_at?: string | null
          estado?: string
          pagada_el?: string | null
          referencia?: string | null
          pagada_por?: string | null
          confirmada_el?: string | null
          declarada_por_agencia?: boolean
          monto_pagado?: number
        }
        Update: {
          id?: string
          reserva_id?: string | null
          agency_id?: string | null
          owner_id?: string | null
          porcentaje?: number | null
          base_amount?: number | null
          commission_amount?: number | null
          created_at?: string | null
          estado?: string
          pagada_el?: string | null
          referencia?: string | null
          pagada_por?: string | null
          confirmada_el?: string | null
          declarada_por_agencia?: boolean
          monto_pagado?: number
        }
        Relationships: [
          {
            foreignKeyName: "commissions_agency_id_fkey"
            columns: ["agency_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commissions_reservation_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: false
            referencedRelation: "reservas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commissions_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comisiones_pagada_por_fkey"
            columns: ["pagada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commissions_reservation_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: false
            referencedRelation: "reservas"
            referencedColumns: ["id"]
          },
        ]
      }
      config_armador: {
        Row: {
          id: string
          empresa_id: string
          pct_deposito: number
          minutos_tbc: number
          politica_cancelacion_id: string | null
          created_at: string
          updated_at: string
          plantilla_contrato: string | null
        }
        Insert: {
          id?: string
          empresa_id: string
          pct_deposito?: number
          minutos_tbc?: number
          politica_cancelacion_id?: string | null
          created_at?: string
          updated_at?: string
          plantilla_contrato?: string | null
        }
        Update: {
          id?: string
          empresa_id?: string
          pct_deposito?: number
          minutos_tbc?: number
          politica_cancelacion_id?: string | null
          created_at?: string
          updated_at?: string
          plantilla_contrato?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "config_armador_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      config_plataforma: {
        Row: {
          id: number
          tasa_reserva: number
          pct_comision_extras: number | null
          quien_asume_stripe: string | null
          tipo_tasa_reserva: string
          pct_tasa_reserva: number
          razon_social: string | null
          nif_cif: string | null
          domicilio_fiscal: string | null
          email_legal: string | null
          texto_aviso_legal: string | null
          texto_privacidad: string | null
          texto_cookies: string | null
          texto_condiciones_plataforma: string | null
          exigir_stripe_agencia: boolean
          stripe_cobro_directo: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: number
          tasa_reserva?: number
          pct_comision_extras?: number | null
          quien_asume_stripe?: string | null
          tipo_tasa_reserva?: string
          pct_tasa_reserva?: number
          razon_social?: string | null
          nif_cif?: string | null
          domicilio_fiscal?: string | null
          email_legal?: string | null
          texto_aviso_legal?: string | null
          texto_privacidad?: string | null
          texto_cookies?: string | null
          texto_condiciones_plataforma?: string | null
          exigir_stripe_agencia?: boolean
          stripe_cobro_directo?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: number
          tasa_reserva?: number
          pct_comision_extras?: number | null
          quien_asume_stripe?: string | null
          tipo_tasa_reserva?: string
          pct_tasa_reserva?: number
          razon_social?: string | null
          nif_cif?: string | null
          domicilio_fiscal?: string | null
          email_legal?: string | null
          texto_aviso_legal?: string | null
          texto_privacidad?: string | null
          texto_cookies?: string | null
          texto_condiciones_plataforma?: string | null
          exigir_stripe_agencia?: boolean
          stripe_cobro_directo?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      contratos: {
        Row: {
          id: string
          reservation_id: string | null
          document_url: string | null
          signed_at: string | null
          version: string | null
          created_at: string | null
          status: string | null
          signed_by: string | null
        }
        Insert: {
          id?: string
          reservation_id?: string | null
          document_url?: string | null
          signed_at?: string | null
          version?: string | null
          created_at?: string | null
          status?: string | null
          signed_by?: string | null
        }
        Update: {
          id?: string
          reservation_id?: string | null
          document_url?: string | null
          signed_at?: string | null
          version?: string | null
          created_at?: string | null
          status?: string | null
          signed_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contracts_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "reservas"
            referencedColumns: ["id"]
          },
        ]
      }
      conversaciones: {
        Row: {
          id: string
          propuesta_id: string | null
          client_id: string | null
          channel: string | null
          created_at: string | null
          agent_last_read_at: string | null
        }
        Insert: {
          id?: string
          propuesta_id?: string | null
          client_id?: string | null
          channel?: string | null
          created_at?: string | null
          agent_last_read_at?: string | null
        }
        Update: {
          id?: string
          propuesta_id?: string | null
          client_id?: string | null
          channel?: string | null
          created_at?: string | null
          agent_last_read_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "conversations_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_proposal_id_fkey"
            columns: ["propuesta_id"]
            isOneToOne: false
            referencedRelation: "propuestas"
            referencedColumns: ["id"]
          },
        ]
      }
      dias_libres: {
        Row: {
          id: string
          usuario_id: string
          empresa_id: string
          fecha_desde: string
          fecha_hasta: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          usuario_id: string
          empresa_id: string
          fecha_desde: string
          fecha_hasta: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          usuario_id?: string
          empresa_id?: string
          fecha_desde?: string
          fecha_hasta?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dias_libres_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dias_libres_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      disponibilidad: {
        Row: {
          id: string
          barco_id: string | null
          fecha: string
          clave_franja: string
          estado: Database["public"]["Enums"]["boat_status"] | null
          expires_at: string | null
          agencia_reservada_id: string | null
          created_at: string | null
          franja_id: string | null
          reserva_externa_id: string | null
        }
        Insert: {
          id?: string
          barco_id?: string | null
          fecha: string
          clave_franja: string
          estado?: Database["public"]["Enums"]["boat_status"] | null
          expires_at?: string | null
          agencia_reservada_id?: string | null
          created_at?: string | null
          franja_id?: string | null
          reserva_externa_id?: string | null
        }
        Update: {
          id?: string
          barco_id?: string | null
          fecha?: string
          clave_franja?: string
          estado?: Database["public"]["Enums"]["boat_status"] | null
          expires_at?: string | null
          agencia_reservada_id?: string | null
          created_at?: string | null
          franja_id?: string | null
          reserva_externa_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "availability_boat_id_fkey"
            columns: ["barco_id"]
            isOneToOne: false
            referencedRelation: "barcos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "availability_reserved_by_agency_fkey"
            columns: ["agencia_reservada_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disponibilidad_franja_id_fkey"
            columns: ["franja_id"]
            isOneToOne: false
            referencedRelation: "franjas_horarias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disponibilidad_reserva_externa_id_fkey"
            columns: ["reserva_externa_id"]
            isOneToOne: false
            referencedRelation: "reservas_externas"
            referencedColumns: ["id"]
          },
        ]
      }
      documentos_trabajador: {
        Row: {
          id: string
          membresia_id: string | null
          usuario_id: string | null
          tipo: string
          archivo: string | null
          caduca_el: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          membresia_id?: string | null
          usuario_id?: string | null
          tipo: string
          archivo?: string | null
          caduca_el?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          membresia_id?: string | null
          usuario_id?: string | null
          tipo?: string
          archivo?: string | null
          caduca_el?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "documentos_trabajador_membresia_id_fkey"
            columns: ["membresia_id"]
            isOneToOne: false
            referencedRelation: "membresias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documentos_trabajador_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      empresas: {
        Row: {
          id: string
          nombre: string
          stripe_account_id: string | null
          created_at: string | null
          tipos: string[]
          razon_social: string | null
          cif: string | null
          direccion_fiscal: string | null
          brand_logo_url: string | null
          brand_color: string | null
          email_from: string | null
          cliente_contacto_nombre: string | null
          cliente_contacto_telefono: string | null
          cliente_contacto_email: string | null
          locale: string
          updated_at: string
          whatsapp_comercial: string | null
          plantilla_bienvenida_lead: string | null
          meta_phone_number_id: string | null
          meta_whatsapp_token: string | null
          meta_template_bienvenida: string | null
          captacion_visual: Json
          resend_api_key: string | null
          resend_from_email: string | null
          nivel_agente: string
        }
        Insert: {
          id?: string
          nombre: string
          stripe_account_id?: string | null
          created_at?: string | null
          tipos?: string[]
          razon_social?: string | null
          cif?: string | null
          direccion_fiscal?: string | null
          brand_logo_url?: string | null
          brand_color?: string | null
          email_from?: string | null
          cliente_contacto_nombre?: string | null
          cliente_contacto_telefono?: string | null
          cliente_contacto_email?: string | null
          locale?: string
          updated_at?: string
          whatsapp_comercial?: string | null
          plantilla_bienvenida_lead?: string | null
          meta_phone_number_id?: string | null
          meta_whatsapp_token?: string | null
          meta_template_bienvenida?: string | null
          captacion_visual?: Json
          resend_api_key?: string | null
          resend_from_email?: string | null
          nivel_agente?: string
        }
        Update: {
          id?: string
          nombre?: string
          stripe_account_id?: string | null
          created_at?: string | null
          tipos?: string[]
          razon_social?: string | null
          cif?: string | null
          direccion_fiscal?: string | null
          brand_logo_url?: string | null
          brand_color?: string | null
          email_from?: string | null
          cliente_contacto_nombre?: string | null
          cliente_contacto_telefono?: string | null
          cliente_contacto_email?: string | null
          locale?: string
          updated_at?: string
          whatsapp_comercial?: string | null
          plantilla_bienvenida_lead?: string | null
          meta_phone_number_id?: string | null
          meta_whatsapp_token?: string | null
          meta_template_bienvenida?: string | null
          captacion_visual?: Json
          resend_api_key?: string | null
          resend_from_email?: string | null
          nivel_agente?: string
        }
        Relationships: []
      }
      extras: {
        Row: {
          id: string
          name: string
          description: string | null
          price: number
          is_active: boolean | null
          created_at: string | null
          empresa_proveedora_id: string | null
          es_gratuito: boolean
        }
        Insert: {
          id?: string
          name: string
          description?: string | null
          price?: number
          is_active?: boolean | null
          created_at?: string | null
          empresa_proveedora_id?: string | null
          es_gratuito?: boolean
        }
        Update: {
          id?: string
          name?: string
          description?: string | null
          price?: number
          is_active?: boolean | null
          created_at?: string | null
          empresa_proveedora_id?: string | null
          es_gratuito?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "extras_empresa_proveedora_id_fkey"
            columns: ["empresa_proveedora_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      franjas_horarias: {
        Row: {
          id: string
          empresa_id: string | null
          puerto: string | null
          nombre: string
          clave: string
          hora_inicio: string
          hora_fin: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          empresa_id?: string | null
          puerto?: string | null
          nombre: string
          clave: string
          hora_inicio: string
          hora_fin: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          empresa_id?: string | null
          puerto?: string | null
          nombre?: string
          clave?: string
          hora_inicio?: string
          hora_fin?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "franjas_horarias_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      gastos_empresa: {
        Row: {
          id: string
          empresa_id: string
          barco_id: string | null
          categoria: string
          concepto: string
          importe: number
          moneda: string
          fecha: string
          factura_url: string | null
          notas: string | null
          creado_por: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          empresa_id: string
          barco_id?: string | null
          categoria: string
          concepto: string
          importe: number
          moneda?: string
          fecha?: string
          factura_url?: string | null
          notas?: string | null
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          empresa_id?: string
          barco_id?: string | null
          categoria?: string
          concepto?: string
          importe?: number
          moneda?: string
          fecha?: string
          factura_url?: string | null
          notas?: string | null
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "gastos_empresa_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gastos_empresa_barco_id_fkey"
            columns: ["barco_id"]
            isOneToOne: false
            referencedRelation: "barcos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gastos_empresa_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      incidencias: {
        Row: {
          id: string
          reservation_id: string | null
          usuario_id: string | null
          description: string | null
          media_urls: Json | null
          status: Database["public"]["Enums"]["incident_status"] | null
          resolved_by: string | null
          created_at: string | null
          tipo: string
          es_fuerza_mayor: boolean
          updated_at: string
          cliente_id: string | null
          resolucion: string
          barco_id: string | null
          origen: string
          cerrada_el: string | null
          coste_reparacion: number | null
        }
        Insert: {
          id?: string
          reservation_id?: string | null
          usuario_id?: string | null
          description?: string | null
          media_urls?: Json | null
          status?: Database["public"]["Enums"]["incident_status"] | null
          resolved_by?: string | null
          created_at?: string | null
          tipo?: string
          es_fuerza_mayor?: boolean
          updated_at?: string
          cliente_id?: string | null
          resolucion?: string
          barco_id?: string | null
          origen?: string
          cerrada_el?: string | null
          coste_reparacion?: number | null
        }
        Update: {
          id?: string
          reservation_id?: string | null
          usuario_id?: string | null
          description?: string | null
          media_urls?: Json | null
          status?: Database["public"]["Enums"]["incident_status"] | null
          resolved_by?: string | null
          created_at?: string | null
          tipo?: string
          es_fuerza_mayor?: boolean
          updated_at?: string
          cliente_id?: string | null
          resolucion?: string
          barco_id?: string | null
          origen?: string
          cerrada_el?: string | null
          coste_reparacion?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "incidencias_barco_id_fkey"
            columns: ["barco_id"]
            isOneToOne: false
            referencedRelation: "barcos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidencias_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidents_reported_by_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidents_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "reservas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidents_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      leads: {
        Row: {
          id: string
          agencia_id: string | null
          client_id: string | null
          source: string | null
          status: string | null
          notes: string | null
          next_action_date: string | null
          created_at: string | null
          first_name: string | null
          last_name: string | null
          email: string | null
          phone: string | null
          budget: number | null
          personas: string | null
          fecha: string | null
          duracion: string | null
          proveniencia: string | null
          proveniencia_detalle: string | null
          referido_por: string | null
          consentimiento_rgpd: boolean
          consentimiento_rgpd_at: string | null
        }
        Insert: {
          id?: string
          agencia_id?: string | null
          client_id?: string | null
          source?: string | null
          status?: string | null
          notes?: string | null
          next_action_date?: string | null
          created_at?: string | null
          first_name?: string | null
          last_name?: string | null
          email?: string | null
          phone?: string | null
          budget?: number | null
          personas?: string | null
          fecha?: string | null
          duracion?: string | null
          proveniencia?: string | null
          proveniencia_detalle?: string | null
          referido_por?: string | null
          consentimiento_rgpd?: boolean
          consentimiento_rgpd_at?: string | null
        }
        Update: {
          id?: string
          agencia_id?: string | null
          client_id?: string | null
          source?: string | null
          status?: string | null
          notes?: string | null
          next_action_date?: string | null
          created_at?: string | null
          first_name?: string | null
          last_name?: string | null
          email?: string | null
          phone?: string | null
          budget?: number | null
          personas?: string | null
          fecha?: string | null
          duracion?: string | null
          proveniencia?: string | null
          proveniencia_detalle?: string | null
          referido_por?: string | null
          consentimiento_rgpd?: boolean
          consentimiento_rgpd_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "leads_agency_id_fkey"
            columns: ["agencia_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
        ]
      }
      lineas_reserva: {
        Row: {
          id: string
          reserva_id: string
          tipo: string
          referencia_id: string | null
          empresa_cobradora_id: string | null
          importe: number
          pct_deposito: number | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          reserva_id: string
          tipo: string
          referencia_id?: string | null
          empresa_cobradora_id?: string | null
          importe?: number
          pct_deposito?: number | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          reserva_id?: string
          tipo?: string
          referencia_id?: string | null
          empresa_cobradora_id?: string | null
          importe?: number
          pct_deposito?: number | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lineas_reserva_empresa_cobradora_id_fkey"
            columns: ["empresa_cobradora_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lineas_reserva_reserva_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: false
            referencedRelation: "reservas"
            referencedColumns: ["id"]
          },
        ]
      }
      membresias: {
        Row: {
          id: string
          usuario_id: string
          empresa_id: string
          puesto: string | null
          permisos: Json
          activo: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          usuario_id: string
          empresa_id: string
          puesto?: string | null
          permisos?: Json
          activo?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          usuario_id?: string
          empresa_id?: string
          puesto?: string | null
          permisos?: Json
          activo?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "membresias_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "membresias_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      mensajes: {
        Row: {
          id: string
          conversacion_id: string | null
          content: string | null
          attachments: Json | null
          created_at: string | null
          sender_type: string | null
        }
        Insert: {
          id?: string
          conversacion_id?: string | null
          content?: string | null
          attachments?: Json | null
          created_at?: string | null
          sender_type?: string | null
        }
        Update: {
          id?: string
          conversacion_id?: string | null
          content?: string | null
          attachments?: Json | null
          created_at?: string | null
          sender_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversacion_id"]
            isOneToOne: false
            referencedRelation: "conversaciones"
            referencedColumns: ["id"]
          },
        ]
      }
      metodos_cobro_trabajador: {
        Row: {
          id: string
          usuario_id: string
          tipo: string
          url: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          usuario_id: string
          tipo: string
          url?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          usuario_id?: string
          tipo?: string
          url?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "metodos_cobro_trabajador_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      movimientos_historial: {
        Row: {
          id: string
          reserva_id: string | null
          propuesta_id: string | null
          agencia_id: string | null
          armador_id: string | null
          capitan_id: string | null
          categoria: string
          titulo: string
          detalle: string | null
          importe: number | null
          actor_nombre: string | null
          created_at: string
        }
        Insert: {
          id?: string
          reserva_id?: string | null
          propuesta_id?: string | null
          agencia_id?: string | null
          armador_id?: string | null
          capitan_id?: string | null
          categoria: string
          titulo: string
          detalle?: string | null
          importe?: number | null
          actor_nombre?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          reserva_id?: string | null
          propuesta_id?: string | null
          agencia_id?: string | null
          armador_id?: string | null
          capitan_id?: string | null
          categoria?: string
          titulo?: string
          detalle?: string | null
          importe?: number | null
          actor_nombre?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "movimientos_historial_reserva_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: false
            referencedRelation: "reservas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_historial_propuesta_id_fkey"
            columns: ["propuesta_id"]
            isOneToOne: false
            referencedRelation: "propuestas"
            referencedColumns: ["id"]
          },
        ]
      }
      notificaciones: {
        Row: {
          id: string
          usuario_id: string | null
          type: string | null
          content: string | null
          is_read: boolean | null
          created_at: string | null
        }
        Insert: {
          id?: string
          usuario_id?: string | null
          type?: string | null
          content?: string | null
          is_read?: boolean | null
          created_at?: string | null
        }
        Update: {
          id?: string
          usuario_id?: string | null
          type?: string | null
          content?: string | null
          is_read?: boolean | null
          created_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      pagos: {
        Row: {
          id: string
          reserva_id: string | null
          type: Database["public"]["Enums"]["payment_type"]
          method: Database["public"]["Enums"]["payment_method"]
          amount: number
          status: Database["public"]["Enums"]["payment_status"] | null
          stripe_payment_intent_id: string | null
          created_at: string | null
          linea_id: string | null
          empresa_cobradora_id: string | null
          application_fee: number | null
          comision_stripe: number | null
          stripe_ids: Json | null
        }
        Insert: {
          id?: string
          reserva_id?: string | null
          type: Database["public"]["Enums"]["payment_type"]
          method: Database["public"]["Enums"]["payment_method"]
          amount: number
          status?: Database["public"]["Enums"]["payment_status"] | null
          stripe_payment_intent_id?: string | null
          created_at?: string | null
          linea_id?: string | null
          empresa_cobradora_id?: string | null
          application_fee?: number | null
          comision_stripe?: number | null
          stripe_ids?: Json | null
        }
        Update: {
          id?: string
          reserva_id?: string | null
          type?: Database["public"]["Enums"]["payment_type"]
          method?: Database["public"]["Enums"]["payment_method"]
          amount?: number
          status?: Database["public"]["Enums"]["payment_status"] | null
          stripe_payment_intent_id?: string | null
          created_at?: string | null
          linea_id?: string | null
          empresa_cobradora_id?: string | null
          application_fee?: number | null
          comision_stripe?: number | null
          stripe_ids?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "pagos_empresa_cobradora_id_fkey"
            columns: ["empresa_cobradora_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_linea_id_fkey"
            columns: ["linea_id"]
            isOneToOne: false
            referencedRelation: "lineas_reserva"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_reservation_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: false
            referencedRelation: "reservas"
            referencedColumns: ["id"]
          },
        ]
      }
      pagos_empleados: {
        Row: {
          id: string
          empresa_id: string
          empleado_id: string
          tipo: string
          concepto: string
          importe: number
          moneda: string
          periodo_desde: string | null
          periodo_hasta: string | null
          fecha_pago: string
          estado: string
          metodo_pago: string | null
          referencia_externa: string | null
          notas: string | null
          creado_por: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          empresa_id: string
          empleado_id: string
          tipo: string
          concepto: string
          importe: number
          moneda?: string
          periodo_desde?: string | null
          periodo_hasta?: string | null
          fecha_pago?: string
          estado?: string
          metodo_pago?: string | null
          referencia_externa?: string | null
          notas?: string | null
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          empresa_id?: string
          empleado_id?: string
          tipo?: string
          concepto?: string
          importe?: number
          moneda?: string
          periodo_desde?: string | null
          periodo_hasta?: string | null
          fecha_pago?: string
          estado?: string
          metodo_pago?: string | null
          referencia_externa?: string | null
          notas?: string | null
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "pagos_empleados_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_empleados_empleado_id_fkey"
            columns: ["empleado_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_empleados_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      pasajeros: {
        Row: {
          id: string
          reserva_id: string | null
          first_name: string
          last_name: string
          document_id: string | null
          created_at: string | null
        }
        Insert: {
          id?: string
          reserva_id?: string | null
          first_name: string
          last_name: string
          document_id?: string | null
          created_at?: string | null
        }
        Update: {
          id?: string
          reserva_id?: string | null
          first_name?: string
          last_name?: string
          document_id?: string | null
          created_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "passengers_reservation_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: false
            referencedRelation: "reservas"
            referencedColumns: ["id"]
          },
        ]
      }
      politicas_cancelacion: {
        Row: {
          id: string
          empresa_id: string
          tramos: Json | null
          causas_fuerza_mayor: string[] | null
          texto_cliente: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          empresa_id: string
          tramos?: Json | null
          causas_fuerza_mayor?: string[] | null
          texto_cliente?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          empresa_id?: string
          tramos?: Json | null
          causas_fuerza_mayor?: string[] | null
          texto_cliente?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "politicas_cancelacion_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      productos_agencia: {
        Row: {
          id: string
          agencia_id: string
          tipo: string
          nombre: string
          precio: number
          componentes: string[] | null
          visibilidad: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          agencia_id: string
          tipo: string
          nombre: string
          precio?: number
          componentes?: string[] | null
          visibilidad?: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          agencia_id?: string
          tipo?: string
          nombre?: string
          precio?: number
          componentes?: string[] | null
          visibilidad?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "productos_agencia_agencia_id_fkey"
            columns: ["agencia_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      propinas: {
        Row: {
          id: string
          reserva_id: string | null
          importe: number
          notas: string | null
          created_at: string | null
          capitan_id: string | null
          metodo: string | null
        }
        Insert: {
          id?: string
          reserva_id?: string | null
          importe: number
          notas?: string | null
          created_at?: string | null
          capitan_id?: string | null
          metodo?: string | null
        }
        Update: {
          id?: string
          reserva_id?: string | null
          importe?: number
          notas?: string | null
          created_at?: string | null
          capitan_id?: string | null
          metodo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "propinas_capitan_id_fkey"
            columns: ["capitan_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tips_reservation_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: false
            referencedRelation: "reservas"
            referencedColumns: ["id"]
          },
        ]
      }
      propuestas: {
        Row: {
          id: string
          agencia_id: string | null
          cliente_id: string | null
          barco_id: string | null
          fecha: string
          clave_franja: string
          base_price: number
          extras_price: number | null
          discount: number | null
          total_price: number
          status: Database["public"]["Enums"]["proposal_status"] | null
          created_at: string | null
          terminos_aceptados_at: string | null
          version_terminos: string | null
          moneda: string
          reserva_externa_id: string | null
        }
        Insert: {
          id?: string
          agencia_id?: string | null
          cliente_id?: string | null
          barco_id?: string | null
          fecha: string
          clave_franja: string
          base_price: number
          extras_price?: number | null
          discount?: number | null
          total_price: number
          status?: Database["public"]["Enums"]["proposal_status"] | null
          created_at?: string | null
          terminos_aceptados_at?: string | null
          version_terminos?: string | null
          moneda?: string
          reserva_externa_id?: string | null
        }
        Update: {
          id?: string
          agencia_id?: string | null
          cliente_id?: string | null
          barco_id?: string | null
          fecha?: string
          clave_franja?: string
          base_price?: number
          extras_price?: number | null
          discount?: number | null
          total_price?: number
          status?: Database["public"]["Enums"]["proposal_status"] | null
          created_at?: string | null
          terminos_aceptados_at?: string | null
          version_terminos?: string | null
          moneda?: string
          reserva_externa_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "proposals_agency_id_fkey"
            columns: ["agencia_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "propuestas_reserva_externa_id_fkey"
            columns: ["reserva_externa_id"]
            isOneToOne: false
            referencedRelation: "reservas_externas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposals_boat_id_fkey"
            columns: ["barco_id"]
            isOneToOne: false
            referencedRelation: "barcos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposals_client_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
        ]
      }
      publicaciones_marketing: {
        Row: {
          id: string
          title: string
          platform: string
          content: string
          boat_id: string | null
          status: string | null
          scheduled_date: string | null
          created_at: string | null
        }
        Insert: {
          id?: string
          title: string
          platform: string
          content: string
          boat_id?: string | null
          status?: string | null
          scheduled_date?: string | null
          created_at?: string | null
        }
        Update: {
          id?: string
          title?: string
          platform?: string
          content?: string
          boat_id?: string | null
          status?: string | null
          scheduled_date?: string | null
          created_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "marketing_posts_boat_id_fkey"
            columns: ["boat_id"]
            isOneToOne: false
            referencedRelation: "barcos"
            referencedColumns: ["id"]
          },
        ]
      }
      reembolsos: {
        Row: {
          id: string
          pago_id: string | null
          importe: number
          motivo: string | null
          incluye_tasa: boolean
          created_at: string
          updated_at: string
          stripe_refund_id: string | null
          stripe_account_id: string | null
          cancelado_por: string | null
          porcentaje: number | null
        }
        Insert: {
          id?: string
          pago_id?: string | null
          importe?: number
          motivo?: string | null
          incluye_tasa?: boolean
          created_at?: string
          updated_at?: string
          stripe_refund_id?: string | null
          stripe_account_id?: string | null
          cancelado_por?: string | null
          porcentaje?: number | null
        }
        Update: {
          id?: string
          pago_id?: string | null
          importe?: number
          motivo?: string | null
          incluye_tasa?: boolean
          created_at?: string
          updated_at?: string
          stripe_refund_id?: string | null
          stripe_account_id?: string | null
          cancelado_por?: string | null
          porcentaje?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "reembolsos_cancelado_por_fkey"
            columns: ["cancelado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reembolsos_pago_id_fkey"
            columns: ["pago_id"]
            isOneToOne: false
            referencedRelation: "pagos"
            referencedColumns: ["id"]
          },
        ]
      }
      registro_auditoria: {
        Row: {
          id: number
          tabla_afectada: string
          operacion: string
          datos_anteriores: Json | null
          datos_nuevos: Json | null
          usuario_id: string | null
          fecha: string | null
        }
        Insert: {
          id: number
          tabla_afectada: string
          operacion: string
          datos_anteriores?: Json | null
          datos_nuevos?: Json | null
          usuario_id?: string | null
          fecha?: string | null
        }
        Update: {
          id?: number
          tabla_afectada?: string
          operacion?: string
          datos_anteriores?: Json | null
          datos_nuevos?: Json | null
          usuario_id?: string | null
          fecha?: string | null
        }
        Relationships: []
      }
      reservas: {
        Row: {
          id: string
          proposal_id: string | null
          cliente_id: string | null
          barco_id: string | null
          fecha: string
          clave_franja: string
          status: Database["public"]["Enums"]["reservation_status"] | null
          total_price: number
          assigned_captain_id: string | null
          created_at: string | null
          cancelada_el: string | null
          cancelada_por: string | null
          motivo_cancelacion: string | null
          checkin_token: string
          email_confirmacion_el: string | null
          notas_especiales: string | null
          sustituciones_stock: Json
          preembarque_48h_el: string | null
          alerta_24h_el: string | null
          es_historica: boolean
          origen_registro: string
          archivo_origen_hash: string | null
          notas_migracion: string | null
          moneda: string
          capitan_nombre: string | null
        }
        Insert: {
          id?: string
          proposal_id?: string | null
          cliente_id?: string | null
          barco_id?: string | null
          fecha: string
          clave_franja: string
          status?: Database["public"]["Enums"]["reservation_status"] | null
          total_price: number
          assigned_captain_id?: string | null
          created_at?: string | null
          cancelada_el?: string | null
          cancelada_por?: string | null
          motivo_cancelacion?: string | null
          checkin_token?: string
          email_confirmacion_el?: string | null
          notas_especiales?: string | null
          sustituciones_stock?: Json
          preembarque_48h_el?: string | null
          alerta_24h_el?: string | null
          es_historica?: boolean
          origen_registro?: string
          archivo_origen_hash?: string | null
          notas_migracion?: string | null
          moneda?: string
          capitan_nombre?: string | null
        }
        Update: {
          id?: string
          proposal_id?: string | null
          cliente_id?: string | null
          barco_id?: string | null
          fecha?: string
          clave_franja?: string
          status?: Database["public"]["Enums"]["reservation_status"] | null
          total_price?: number
          assigned_captain_id?: string | null
          created_at?: string | null
          cancelada_el?: string | null
          cancelada_por?: string | null
          motivo_cancelacion?: string | null
          checkin_token?: string
          email_confirmacion_el?: string | null
          notas_especiales?: string | null
          sustituciones_stock?: Json
          preembarque_48h_el?: string | null
          alerta_24h_el?: string | null
          es_historica?: boolean
          origen_registro?: string
          archivo_origen_hash?: string | null
          notas_migracion?: string | null
          moneda?: string
          capitan_nombre?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reservas_cancelada_por_fkey"
            columns: ["cancelada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservations_assigned_captain_id_fkey"
            columns: ["assigned_captain_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservations_boat_id_fkey"
            columns: ["barco_id"]
            isOneToOne: false
            referencedRelation: "barcos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservations_client_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservations_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "propuestas"
            referencedColumns: ["id"]
          },
        ]
      }
      reserva_tripulacion: {
        Row: {
          id: string
          reserva_id: string
          usuario_id: string
          rol_en_salida: string
          created_at: string
        }
        Insert: {
          id?: string
          reserva_id: string
          usuario_id: string
          rol_en_salida?: string
          created_at?: string
        }
        Update: {
          id?: string
          reserva_id?: string
          usuario_id?: string
          rol_en_salida?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reserva_tripulacion_reserva_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: false
            referencedRelation: "reservas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reserva_tripulacion_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      reserva_contratos: {
        Row: {
          id: string
          reserva_id: string
          capitan_id: string | null
          capitan_nombre: string
          titular_nombre: string
          titular_documento: string
          acompanantes: Json
          texto_contrato: string
          firma_datos: string
          firmado_en: string
          creado_en: string
          actualizado_en: string
          firmado_externamente: boolean
        }
        Insert: {
          id?: string
          reserva_id: string
          capitan_id?: string | null
          capitan_nombre: string
          titular_nombre: string
          titular_documento: string
          acompanantes?: Json
          texto_contrato: string
          firma_datos: string
          firmado_en?: string
          creado_en?: string
          actualizado_en?: string
          firmado_externamente?: boolean
        }
        Update: {
          id?: string
          reserva_id?: string
          capitan_id?: string | null
          capitan_nombre?: string
          titular_nombre?: string
          titular_documento?: string
          acompanantes?: Json
          texto_contrato?: string
          firma_datos?: string
          firmado_en?: string
          creado_en?: string
          actualizado_en?: string
          firmado_externamente?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "reserva_contratos_reserva_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: false
            referencedRelation: "reservas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reserva_contratos_capitan_id_fkey"
            columns: ["capitan_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      reservas_externas: {
        Row: {
          id: string
          empresa_id: string
          barco_id: string
          feed_id: string | null
          plataforma: string
          uid_externo: string
          resumen: string | null
          cliente_nombre: string | null
          cliente_email: string | null
          fecha_inicio: string
          fecha_fin: string
          hora_inicio: string | null
          hora_fin: string | null
          clave_franja: string | null
          importe: number | null
          moneda: string
          estado: string
          origen: string
          datos_origen: Json
          created_at: string
          updated_at: string
          expira_el: string | null
        }
        Insert: {
          id?: string
          empresa_id: string
          barco_id: string
          feed_id?: string | null
          plataforma?: string
          uid_externo: string
          resumen?: string | null
          cliente_nombre?: string | null
          cliente_email?: string | null
          fecha_inicio: string
          fecha_fin: string
          hora_inicio?: string | null
          hora_fin?: string | null
          clave_franja?: string | null
          importe?: number | null
          moneda?: string
          estado?: string
          origen?: string
          datos_origen?: Json
          created_at?: string
          updated_at?: string
          expira_el?: string | null
        }
        Update: {
          id?: string
          empresa_id?: string
          barco_id?: string
          feed_id?: string | null
          plataforma?: string
          uid_externo?: string
          resumen?: string | null
          cliente_nombre?: string | null
          cliente_email?: string | null
          fecha_inicio?: string
          fecha_fin?: string
          hora_inicio?: string | null
          hora_fin?: string | null
          clave_franja?: string | null
          importe?: number | null
          moneda?: string
          estado?: string
          origen?: string
          datos_origen?: Json
          created_at?: string
          updated_at?: string
          expira_el?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reservas_externas_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservas_externas_barco_id_fkey"
            columns: ["barco_id"]
            isOneToOne: false
            referencedRelation: "barcos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservas_externas_feed_id_fkey"
            columns: ["feed_id"]
            isOneToOne: false
            referencedRelation: "canales_feeds_ical"
            referencedColumns: ["id"]
          },
        ]
      }
      solicitudes_deposito_broker: {
        Row: {
          id: string
          empresa_id: string
          agencia_id: string | null
          reserva_id: string | null
          barco_id: string | null
          cliente_nombre: string | null
          importe: number
          metodo: string
          referencia: string | null
          fecha_cobro: string
          estado: string
          saldo_recalculado: number | null
          verificado_por: string | null
          verificado_el: string | null
          motivo_rechazo: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          empresa_id: string
          agencia_id?: string | null
          reserva_id?: string | null
          barco_id?: string | null
          cliente_nombre?: string | null
          importe: number
          metodo?: string
          referencia?: string | null
          fecha_cobro?: string
          estado?: string
          saldo_recalculado?: number | null
          verificado_por?: string | null
          verificado_el?: string | null
          motivo_rechazo?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          empresa_id?: string
          agencia_id?: string | null
          reserva_id?: string | null
          barco_id?: string | null
          cliente_nombre?: string | null
          importe?: number
          metodo?: string
          referencia?: string | null
          fecha_cobro?: string
          estado?: string
          saldo_recalculado?: number | null
          verificado_por?: string | null
          verificado_el?: string | null
          motivo_rechazo?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "solicitudes_deposito_broker_agencia_id_fkey"
            columns: ["agencia_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solicitudes_deposito_broker_barco_id_fkey"
            columns: ["barco_id"]
            isOneToOne: false
            referencedRelation: "barcos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solicitudes_deposito_broker_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solicitudes_deposito_broker_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solicitudes_deposito_broker_reserva_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: false
            referencedRelation: "reservas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solicitudes_deposito_broker_verificado_por_fkey"
            columns: ["verificado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_paquete_base: {
        Row: {
          id: string
          empresa_id: string
          nombre: string
          categoria: string
          unidad: string
          modo_calculo: string
          cantidad_por_pasajero: number | null
          cantidad_fija: number | null
          orden: number
          activo: boolean
          notas: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          empresa_id: string
          nombre: string
          categoria?: string
          unidad?: string
          modo_calculo?: string
          cantidad_por_pasajero?: number | null
          cantidad_fija?: number | null
          orden?: number
          activo?: boolean
          notas?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          empresa_id?: string
          nombre?: string
          categoria?: string
          unidad?: string
          modo_calculo?: string
          cantidad_por_pasajero?: number | null
          cantidad_fija?: number | null
          orden?: number
          activo?: boolean
          notas?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_paquete_base_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      reserva_checklist_items: {
        Row: {
          id: string
          reserva_id: string
          origen: string
          extra_id: string | null
          nombre_snapshot: string
          completado: boolean
          completado_por: string | null
          completado_el: string | null
          orden: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          reserva_id: string
          origen: string
          extra_id?: string | null
          nombre_snapshot: string
          completado?: boolean
          completado_por?: string | null
          completado_el?: string | null
          orden?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          reserva_id?: string
          origen?: string
          extra_id?: string | null
          nombre_snapshot?: string
          completado?: boolean
          completado_por?: string | null
          completado_el?: string | null
          orden?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reserva_checklist_items_reserva_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: false
            referencedRelation: "reservas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reserva_checklist_items_extra_id_fkey"
            columns: ["extra_id"]
            isOneToOne: false
            referencedRelation: "extras"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reserva_checklist_items_completado_por_fkey"
            columns: ["completado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      tareas: {
        Row: {
          id: string
          reservation_id: string | null
          usuario_id: string | null
          description: string | null
          due_date: string | null
          status: Database["public"]["Enums"]["task_status"] | null
          created_at: string | null
        }
        Insert: {
          id?: string
          reservation_id?: string | null
          usuario_id?: string | null
          description?: string | null
          due_date?: string | null
          status?: Database["public"]["Enums"]["task_status"] | null
          created_at?: string | null
        }
        Update: {
          id?: string
          reservation_id?: string | null
          usuario_id?: string | null
          description?: string | null
          due_date?: string | null
          status?: Database["public"]["Enums"]["task_status"] | null
          created_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tasks_assigned_to_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "reservas"
            referencedColumns: ["id"]
          },
        ]
      }
      tarifas: {
        Row: {
          id: string
          barco_id: string | null
          temporada_id: string | null
          duracion_horas: number
          price: number
          discount_pct: number | null
          created_at: string | null
          route: string
        }
        Insert: {
          id?: string
          barco_id?: string | null
          temporada_id?: string | null
          duracion_horas: number
          price: number
          discount_pct?: number | null
          created_at?: string | null
          route?: string
        }
        Update: {
          id?: string
          barco_id?: string | null
          temporada_id?: string | null
          duracion_horas?: number
          price?: number
          discount_pct?: number | null
          created_at?: string | null
          route?: string
        }
        Relationships: [
          {
            foreignKeyName: "rates_boat_id_fkey"
            columns: ["barco_id"]
            isOneToOne: false
            referencedRelation: "barcos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rates_season_id_fkey"
            columns: ["temporada_id"]
            isOneToOne: false
            referencedRelation: "temporadas"
            referencedColumns: ["id"]
          },
        ]
      }
      comision_abonos: {
        Row: {
          id: string
          comision_id: string | null
          empresa_emisora_id: string | null
          rol_actor: string
          monto: number
          referencia: string | null
          notas: string | null
          created_at: string
          comprobante_url: string | null
          metodo_pago: string | null
          estado_verificacion: string
          motivo_rechazo: string | null
          verificado_el: string | null
        }
        Insert: {
          id?: string
          comision_id?: string | null
          empresa_emisora_id?: string | null
          rol_actor: string
          monto: number
          referencia?: string | null
          notas?: string | null
          created_at?: string
          comprobante_url?: string | null
          metodo_pago?: string | null
          estado_verificacion?: string
          motivo_rechazo?: string | null
          verificado_el?: string | null
        }
        Update: {
          id?: string
          comision_id?: string | null
          empresa_emisora_id?: string | null
          rol_actor?: string
          monto?: number
          referencia?: string | null
          notas?: string | null
          created_at?: string
          comprobante_url?: string | null
          metodo_pago?: string | null
          estado_verificacion?: string
          motivo_rechazo?: string | null
          verificado_el?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "comision_abonos_comision_id_fkey"
            columns: ["comision_id"]
            isOneToOne: false
            referencedRelation: "comisiones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comision_abonos_empresa_emisora_id_fkey"
            columns: ["empresa_emisora_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      temporadas: {
        Row: {
          id: string
          name: string
          start_date: string | null
          end_date: string | null
          created_at: string | null
        }
        Insert: {
          id?: string
          name: string
          start_date?: string | null
          end_date?: string | null
          created_at?: string | null
        }
        Update: {
          id?: string
          name?: string
          start_date?: string | null
          end_date?: string | null
          created_at?: string | null
        }
        Relationships: []
      }
      temporada_tramos: {
        Row: {
          id: string
          temporada: number
          nombre: string
          desde: string
          hasta: string
          orden: number
          activo: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          temporada: number
          nombre: string
          desde: string
          hasta: string
          orden?: number
          activo?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          temporada?: number
          nombre?: string
          desde?: string
          hasta?: string
          orden?: number
          activo?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      temporada_tramos_franjas: {
        Row: {
          id: string
          tramo_id: string
          tipo: string
          nombre: string
          hora_inicio: string
          hora_fin: string
          nota: string | null
          orden: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          tramo_id: string
          tipo: string
          nombre: string
          hora_inicio: string
          hora_fin: string
          nota?: string | null
          orden?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          tramo_id?: string
          tipo?: string
          nombre?: string
          hora_inicio?: string
          hora_fin?: string
          nota?: string | null
          orden?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "temporada_tramos_franjas_tramo_id_fkey"
            columns: ["tramo_id"]
            isOneToOne: false
            referencedRelation: "temporada_tramos"
            referencedColumns: ["id"]
          },
        ]
      }
      usuarios: {
        Row: {
          id: string
          auth_id: string | null
          role: Database["public"]["Enums"]["user_role"]
          first_name: string | null
          last_name: string | null
          phone: string | null
          created_at: string | null
          email: string | null
          locale: string
          updated_at: string
          avatar_url: string | null
          idioma: string
        }
        Insert: {
          id?: string
          auth_id?: string | null
          role: Database["public"]["Enums"]["user_role"]
          first_name?: string | null
          last_name?: string | null
          phone?: string | null
          created_at?: string | null
          email?: string | null
          locale?: string
          updated_at?: string
          avatar_url?: string | null
          idioma?: string
        }
        Update: {
          id?: string
          auth_id?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          first_name?: string | null
          last_name?: string | null
          phone?: string | null
          created_at?: string | null
          email?: string | null
          locale?: string
          updated_at?: string
          avatar_url?: string | null
          idioma?: string
        }
        Relationships: []
      }
      whatsapp_conversaciones: {
        Row: {
          id: string
          empresa_id: string
          telefono_cliente: string
          nombre_cliente: string | null
          ultimo_mensaje: string | null
          ultimo_mensaje_el: string
          no_leidos: number
        }
        Insert: {
          id?: string
          empresa_id: string
          telefono_cliente: string
          nombre_cliente?: string | null
          ultimo_mensaje?: string | null
          ultimo_mensaje_el?: string
          no_leidos?: number
        }
        Update: {
          id?: string
          empresa_id?: string
          telefono_cliente?: string
          nombre_cliente?: string | null
          ultimo_mensaje?: string | null
          ultimo_mensaje_el?: string
          no_leidos?: number
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_conversaciones_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_mensajes: {
        Row: {
          id: string
          conversacion_id: string
          direccion: string
          cuerpo: string
          meta_message_id: string | null
          enviado_por: string | null
          created_at: string
        }
        Insert: {
          id?: string
          conversacion_id: string
          direccion: string
          cuerpo: string
          meta_message_id?: string | null
          enviado_por?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          conversacion_id?: string
          direccion?: string
          cuerpo?: string
          meta_message_id?: string | null
          enviado_por?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_mensajes_conversacion_id_fkey"
            columns: ["conversacion_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_conversaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_mensajes_enviado_por_fkey"
            columns: ["enviado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      anios_reservas: {
        Args: Record<PropertyKey, never>
        Returns: {
          anio: number
          es_historica: boolean
        }[]
      }
      arm_detectar_alertas_operativas: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      confirmar_pago_propuesta: {
        Args: { p_propuesta_id: string; p_pagos: Json }
        Returns: {
          reserva_id: string
          total: number
          pago_inicial: number
          saldo_barco: number
          deposito_barco: number
          tasa_plataforma: number
          estado: string
          ya_confirmada: boolean
        }[]
      }
      asignar_trabajador: {
        Args: { p_reserva_id: string; p_usuario_id: string; p_puesto: string }
        Returns: string
      }
      barcos_disponibles: {
        Args: { p_fecha: string; p_clave_franja: string; p_agencia_id?: string | null }
        Returns: {
          barco_id: string
          nombre: string
          capacidad: number
          precio_base: number
          empresa_id: string
          empresa_nombre: string
        }[]
      }
      cobrar_saldo_manual: {
        Args: { p_reserva_id: string; p_metodo: string }
        Returns: {
          pago_id: string
          importe: number
        }[]
      }
      comisiones_ledger: {
        Args: Record<PropertyKey, never>
        Returns: {
          comision_id: string
          reserva_id: string | null
          estado: string
          porcentaje: number | null
          base_amount: number | null
          commission_amount: number | null
          monto_pagado: number
          creada_el: string | null
          pagada_el: string | null
          confirmada_el: string | null
          referencia: string | null
          declarada_por_agencia: boolean
          owner_id: string | null
          owner_nombre: string | null
          agency_id: string | null
          agency_nombre: string | null
          barco_nombre: string | null
          fecha_charter: string | null
          clave_franja: string | null
          cliente_nombre: string | null
        }[]
      }
      desglose_propuesta: {
        Args: { p_propuesta_id: string }
        Returns: {
          tipo: string
          referencia_id: string | null
          empresa_cobradora_id: string | null
          empresa_nombre: string
          concepto: string
          importe: number
          pct_deposito: number | null
        }[]
      }
      liberar_tbc: {
        Args: { p_barco_id: string; p_fecha: string; p_clave_franja: string }
        Returns: boolean
      }
      liberar_tbc_expirados: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      liberar_tbc_externas_expiradas: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      mi_contexto_empresas: {
        Args: Record<PropertyKey, never>
        Returns: {
          usuario_id: string
          membresia_id: string | null
          empresa_id: string | null
          empresa_nombre: string | null
          tipos: string[]
          permisos: Json
          puesto: string | null
          activo: boolean
          nivel_agente: string
        }[]
      }
      operacion_salidas: {
        Args: { p_fecha?: string | null; p_solo_asignadas?: boolean | null }
        Returns: {
          reserva_id: string
          fecha: string
          clave_franja: string
          hora_inicio: string | null
          hora_fin: string | null
          barco_nombre: string | null
          barco_empresa: string | null
          titular: string | null
          pasajeros: number
          extras: string | null
          estado: string
          capitan: string | null
          tripulacion: string | null
          pendiente_cobro: number
        }[]
      }
      registrar_cancelacion: {
        Args: { p_reserva_id: string; p_motivo: string; p_detalle?: string | null }
        Returns: {
          reserva_id: string
          estado: string
          comision_anulada: boolean
          franja_liberada: boolean
        }[]
      }
      reservar_tbc: {
        Args: { p_barco_id: string; p_fecha: string; p_clave_franja: string; p_agencia_id?: string | null }
        Returns: {
          disponibilidad_id: string
          expira_el: string
          minutos_tbc: number
        }[]
      }
      vincular_perfil: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      saldo_pendiente_reserva: {
        Args: { p_reserva_id: string }
        Returns: number
      }
    }
    Enums: {
      boat_status: "disponible" | "reservado" | "tbc" | "bloqueado"
      incident_status: "abierta" | "en_revision" | "resuelta"
      payment_method: "stripe" | "transferencia" | "efectivo" | "tarjeta_manual"
      payment_status: "pendiente" | "completado" | "fallido" | "reembolsado"
      payment_type: "deposito" | "saldo" | "extra" | "tarifa_fija" | "propina"
      proposal_status: "borrador" | "enviada" | "aceptada" | "rechazada" | "expirada"
      reservation_status: "pendiente_pago" | "confirmada" | "completada" | "cancelada" | "pagada" | "en_curso"
      task_status: "pendiente" | "en_progreso" | "completada"
      user_role: "admin" | "agencia" | "armador" | "coordinador" | "capitan" | "cliente" | "mecanico"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      boat_status: [
        "disponible",
        "reservado",
        "tbc",
        "bloqueado",
      ],
      incident_status: [
        "abierta",
        "en_revision",
        "resuelta",
      ],
      payment_method: [
        "stripe",
        "transferencia",
        "efectivo",
        "tarjeta_manual",
      ],
      payment_status: [
        "pendiente",
        "completado",
        "fallido",
        "reembolsado",
      ],
      payment_type: [
        "deposito",
        "saldo",
        "extra",
        "tarifa_fija",
        "propina",
      ],
      proposal_status: [
        "borrador",
        "enviada",
        "aceptada",
        "rechazada",
        "expirada",
      ],
      reservation_status: [
        "pendiente_pago",
        "confirmada",
        "completada",
        "cancelada",
        "pagada",
        "en_curso",
      ],
      task_status: [
        "pendiente",
        "en_progreso",
        "completada",
      ],
      user_role: [
        "admin",
        "agencia",
        "armador",
        "coordinador",
        "capitan",
        "cliente",
        "mecanico",
      ],
    },
  },
} as const
