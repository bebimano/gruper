export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      client_equipment: {
        Row: {
          client_name: string
          created_at: string
          direccion: string
          id: string
          modelo: string
          num_serie: string
          poblacion: string
          tipo_maquina: string
        }
        ComputedFields: never
        Insert: {
          client_name: string
          created_at?: string
          direccion?: string
          id?: string
          modelo?: string
          num_serie?: string
          poblacion?: string
          tipo_maquina?: string
        }
        Update: {
          client_name?: string
          created_at?: string
          direccion?: string
          id?: string
          modelo?: string
          num_serie?: string
          poblacion?: string
          tipo_maquina?: string
        }
        Relationships: []
      }
      contact_submissions: {
        Row: {
          company: string
          created_at: string
          id: string
          message: string
          name: string
          phone: string
        }
        ComputedFields: never
        Insert: {
          company: string
          created_at?: string
          id?: string
          message: string
          name: string
          phone: string
        }
        Update: {
          company?: string
          created_at?: string
          id?: string
          message?: string
          name?: string
          phone?: string
        }
        Relationships: []
      }
      jobs: {
        Row: {
          assigned_to: string | null
          client: string
          created_at: string
          description: string
          id: string
          status: string
          status_note: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          client?: string
          created_at?: string
          description?: string
          id?: string
          status?: string
          status_note?: string
          title: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          client?: string
          created_at?: string
          description?: string
          id?: string
          status?: string
          status_note?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      machine_access: {
        Row: {
          machine_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          machine_id: string
          user_id: string
        }
        Update: {
          machine_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "machine_access_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
        ]
      }
      machine_opens: {
        Row: {
          id: string
          machine_id: string
          opened_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          machine_id: string
          opened_at?: string
          user_id?: string
        }
        Update: {
          id?: string
          machine_id?: string
          opened_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "machine_opens_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
        ]
      }
      machines: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          url: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          url?: string
        }
        Relationships: []
      }
      material_source: {
        Row: {
          id: number
          kind: string
          name: string
          synced_at: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          id?: number
          kind?: string
          name?: string
          synced_at?: string
          url?: string | null
        }
        Update: {
          id?: number
          kind?: string
          name?: string
          synced_at?: string
          url?: string | null
        }
        Relationships: []
      }
      materials: {
        Row: {
          codigo: string
          created_at: string
          descripcion: string
          id: string
          stock: string
        }
        ComputedFields: never
        Insert: {
          codigo?: string
          created_at?: string
          descripcion?: string
          id?: string
          stock?: string
        }
        Update: {
          codigo?: string
          created_at?: string
          descripcion?: string
          id?: string
          stock?: string
        }
        Relationships: []
      }
      notification_settings: {
        Row: {
          enabled: boolean
          event: string
          recipients: string[]
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          event: string
          recipients?: string[]
        }
        Update: {
          enabled?: boolean
          event?: string
          recipients?: string[]
        }
        Relationships: []
      }
      profiles: {
        Row: {
          can_request_edit: boolean
          can_view_all_reports: boolean
          can_work_reports: boolean
          created_at: string
          id: string
          username: string
        }
        ComputedFields: never
        Insert: {
          can_request_edit?: boolean
          can_view_all_reports?: boolean
          can_work_reports?: boolean
          created_at?: string
          id: string
          username: string
        }
        Update: {
          can_request_edit?: boolean
          can_view_all_reports?: boolean
          can_work_reports?: boolean
          created_at?: string
          id?: string
          username?: string
        }
        Relationships: []
      }
      push_tokens: {
        Row: {
          platform: string
          token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          platform?: string
          token: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          platform?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      report_contacts: {
        Row: {
          created_at: string
          email: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      report_fixed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
        }
        Relationships: []
      }
      report_opens: {
        Row: {
          id: string
          opened_at: string
          report_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          opened_at?: string
          report_id: string
          user_id?: string
        }
        Update: {
          id?: string
          opened_at?: string
          report_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "report_opens_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "work_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      telemetry_access: {
        Row: {
          machine_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          machine_id: string
          user_id: string
        }
        Update: {
          machine_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "telemetry_access_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "telemetry_sources"
            referencedColumns: ["machine_id"]
          },
          {
            foreignKeyName: "telemetry_access_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      telemetry_ingest_keys: {
        Row: {
          key_hash: string
          machine_id: string
        }
        ComputedFields: never
        Insert: {
          key_hash: string
          machine_id: string
        }
        Update: {
          key_hash?: string
          machine_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "telemetry_ingest_keys_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: true
            referencedRelation: "telemetry_sources"
            referencedColumns: ["machine_id"]
          },
        ]
      }
      telemetry_readings: {
        Row: {
          id: string
          machine_id: string
          received_at: string
          values: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          id?: string
          machine_id: string
          received_at?: string
          values: NonNullable<Json>
        }
        Update: {
          id?: string
          machine_id?: string
          received_at?: string
          values?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "telemetry_readings_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "telemetry_sources"
            referencedColumns: ["machine_id"]
          },
        ]
      }
      telemetry_sources: {
        Row: {
          machine_id: string
          topic: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          machine_id: string
          topic: string
          updated_at?: string
        }
        Update: {
          machine_id?: string
          topic?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "telemetry_sources_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: true
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      work_reports: {
        Row: {
          closed: boolean
          created_at: string
          data: NonNullable<Json>
          edit_requested: boolean
          edit_used: boolean
          id: string
          number: number
          summary_cliente: string | null
          summary_tecnico: string | null
          summary_tipo: string | null
          updated_at: string
          user_id: string
          user_number: number | null
        }
        ComputedFields: never
        Insert: {
          closed?: boolean
          created_at?: string
          data?: NonNullable<Json>
          edit_requested?: boolean
          edit_used?: boolean
          id?: string
          number?: number
          summary_cliente?: never
          summary_tecnico?: never
          summary_tipo?: never
          updated_at?: string
          user_id?: string
          user_number?: number | null
        }
        Update: {
          closed?: boolean
          created_at?: string
          data?: NonNullable<Json>
          edit_requested?: boolean
          edit_used?: boolean
          id?: string
          number?: number
          summary_cliente?: never
          summary_tecnico?: never
          summary_tipo?: never
          updated_at?: string
          user_id?: string
          user_number?: number | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_exists: { Args: Record<PropertyKey, never>; Returns: boolean }
      can_work_reports: { Args: { _user_id: string }; Returns: boolean }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      list_telemetry_machines: {
        Args: Record<PropertyKey, never>
        Returns: {
          machine_id: string
          name: string
        }[]
      }
      request_report_edit: { Args: { _id: string }; Returns: undefined }
      set_job_status: {
        Args: { _id: string; _note: string; _status: string }
        Returns: undefined
      }
      show_limit: { Args: Record<PropertyKey, never>; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
    }
    Enums: {
      app_role: "admin" | "client"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
      app_role: ["admin", "client"],
    },
  },
} as const
