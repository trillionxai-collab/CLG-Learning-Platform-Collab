export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      certificates: {
        Row: {
          course_id: string | null
          course_title: string
          credential_id: string
          duration_seconds: number
          id: string
          issued_at: string
          lesson_count: number
          name_on_certificate: string
          user_id: string
        }
        Insert: {
          course_id?: string | null
          course_title: string
          credential_id: string
          duration_seconds: number
          id?: string
          issued_at?: string
          lesson_count: number
          name_on_certificate: string
          user_id: string
        }
        Update: {
          course_id?: string | null
          course_title?: string
          credential_id?: string
          duration_seconds?: number
          id?: string
          issued_at?: string
          lesson_count?: number
          name_on_certificate?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "certificates_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "certificates_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      courses: {
        Row: {
          created_at: string
          description: string
          id: string
          slug: string
          sort_order: number
          status: string
          thumbnail_crop: Json | null
          thumbnail_path: string | null
          thumbnail_source_path: string | null
          title: string
          topic: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string
          id?: string
          slug: string
          sort_order?: number
          status?: string
          thumbnail_crop?: Json | null
          thumbnail_path?: string | null
          thumbnail_source_path?: string | null
          title: string
          topic: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          slug?: string
          sort_order?: number
          status?: string
          thumbnail_crop?: Json | null
          thumbnail_path?: string | null
          thumbnail_source_path?: string | null
          title?: string
          topic?: string
          updated_at?: string
        }
        Relationships: []
      }
      lesson_progress: {
        Row: {
          completed_at: string | null
          last_position: number
          lesson_id: string
          seconds_watched: number
          updated_at: string
          user_id: string
          watched_until: number
        }
        Insert: {
          completed_at?: string | null
          last_position?: number
          lesson_id: string
          seconds_watched?: number
          updated_at?: string
          user_id: string
          watched_until?: number
        }
        Update: {
          completed_at?: string | null
          last_position?: number
          lesson_id?: string
          seconds_watched?: number
          updated_at?: string
          user_id?: string
          watched_until?: number
        }
        Relationships: [
          {
            foreignKeyName: "lesson_progress_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lesson_progress_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      lessons: {
        Row: {
          bunny_video_id: string
          course_id: string
          created_at: string
          description: string
          duration_seconds: number
          id: string
          is_free_preview: boolean
          position: number
          status: string
          thumbnail_crop: Json | null
          thumbnail_path: string | null
          thumbnail_source_path: string | null
          title: string
          updated_at: string
        }
        Insert: {
          bunny_video_id: string
          course_id: string
          created_at?: string
          description?: string
          duration_seconds?: number
          id?: string
          is_free_preview?: boolean
          position: number
          status?: string
          thumbnail_crop?: Json | null
          thumbnail_path?: string | null
          thumbnail_source_path?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          bunny_video_id?: string
          course_id?: string
          created_at?: string
          description?: string
          duration_seconds?: number
          id?: string
          is_free_preview?: boolean
          position?: number
          status?: string
          thumbnail_crop?: Json | null
          thumbnail_path?: string | null
          thumbnail_source_path?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lessons_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_settings: {
        Row: {
          enabled: boolean
          fee_paise: number
          id: boolean
          updated_at: string
        }
        Insert: {
          enabled?: boolean
          fee_paise?: number
          id?: boolean
          updated_at?: string
        }
        Update: {
          enabled?: boolean
          fee_paise?: number
          id?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      phone_codes: {
        Row: {
          code_hash: string
          expires_at: string
          failed_attempts: number
          phone: string
          sends: number
          sent_at: string
          verified_at: string | null
          window_start: string
        }
        Insert: {
          code_hash: string
          expires_at: string
          failed_attempts?: number
          phone: string
          sends?: number
          sent_at?: string
          verified_at?: string | null
          window_start?: string
        }
        Update: {
          code_hash?: string
          expires_at?: string
          failed_attempts?: number
          phone?: string
          sends?: number
          sent_at?: string
          verified_at?: string | null
          window_start?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_path: string | null
          code_sign_in_until: string | null
          created_at: string
          email: string
          email_verified_at: string | null
          full_name: string | null
          id: string
          joined_free: boolean
          lesson_reminders: boolean
          phone: string | null
          role: string
          signup_completed_at: string | null
        }
        Insert: {
          avatar_path?: string | null
          code_sign_in_until?: string | null
          created_at?: string
          email: string
          email_verified_at?: string | null
          full_name?: string | null
          id: string
          joined_free?: boolean
          lesson_reminders?: boolean
          phone?: string | null
          role?: string
          signup_completed_at?: string | null
        }
        Update: {
          avatar_path?: string | null
          code_sign_in_until?: string | null
          created_at?: string
          email?: string
          email_verified_at?: string | null
          full_name?: string | null
          id?: string
          joined_free?: boolean
          lesson_reminders?: boolean
          phone?: string | null
          role?: string
          signup_completed_at?: string | null
        }
        Relationships: []
      }
      purchases: {
        Row: {
          amount_paise: number
          created_at: string
          id: string
          method: string | null
          paid_at: string | null
          razorpay_order_id: string
          razorpay_payment_id: string | null
          receipt_no: string | null
          status: string
          user_id: string
        }
        Insert: {
          amount_paise: number
          created_at?: string
          id?: string
          method?: string | null
          paid_at?: string | null
          razorpay_order_id: string
          razorpay_payment_id?: string | null
          receipt_no?: string | null
          status?: string
          user_id: string
        }
        Update: {
          amount_paise?: number
          created_at?: string
          id?: string
          method?: string | null
          paid_at?: string | null
          razorpay_order_id?: string
          razorpay_payment_id?: string | null
          receipt_no?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchases_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      resources: {
        Row: {
          allow_download: boolean
          course_id: string | null
          cover_crop: Json | null
          cover_path: string | null
          cover_source_path: string | null
          created_at: string
          description: string
          file_name: string
          file_path: string
          id: string
          lesson_id: string | null
          size_bytes: number
          status: string
          title: string
          type: string
          updated_at: string
        }
        Insert: {
          allow_download?: boolean
          course_id?: string | null
          cover_crop?: Json | null
          cover_path?: string | null
          cover_source_path?: string | null
          created_at?: string
          description?: string
          file_name: string
          file_path: string
          id?: string
          lesson_id?: string | null
          size_bytes: number
          status?: string
          title: string
          type: string
          updated_at?: string
        }
        Update: {
          allow_download?: boolean
          course_id?: string | null
          cover_crop?: Json | null
          cover_path?: string | null
          cover_source_path?: string | null
          created_at?: string
          description?: string
          file_name?: string
          file_path?: string
          id?: string
          lesson_id?: string | null
          size_bytes?: number
          status?: string
          title?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "resources_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "resources_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_items: {
        Row: {
          course_id: string | null
          created_at: string
          id: string
          lesson_id: string | null
          user_id: string
        }
        Insert: {
          course_id?: string | null
          created_at?: string
          id?: string
          lesson_id?: string | null
          user_id: string
        }
        Update: {
          course_id?: string | null
          created_at?: string
          id?: string
          lesson_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_items_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_items_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_items_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_content_stats: {
        Args: never
        Returns: {
          id: string
          kind: string
          total: number
        }[]
      }
      admin_list_users: {
        Args: { p_access: string; p_lim: number; p_off: number; p_q: string }
        Returns: {
          email: string
          full_name: string
          has_access: boolean
          has_duplicate: boolean
          id: string
          joined_free: boolean
          last_sign_in_at: string
          latest_course_percent: number
          latest_course_title: string
          phone: string
          total: number
        }[]
      }
      admin_overview_stats: {
        Args: never
        Returns: {
          avg_completion_percent: number
          draft_lessons: number
          new_this_week: number
          paid_users: number
          published_courses: number
          published_lessons: number
          total_users: number
        }[]
      }
      admin_recent_activity: {
        Args: { lim: number }
        Returns: {
          actor_name: string
          at: string
          kind: string
          text: string
        }[]
      }
      admin_top_courses: {
        Args: { lim: number }
        Returns: {
          avg_completion_percent: number
          id: string
          learners: number
          lesson_count: number
          slug: string
          thumbnail_path: string
          title: string
        }[]
      }
      check_phone_code: {
        Args: { p_code_hash: string; p_phone: string }
        Returns: string
      }
      custom_access_token_hook: { Args: { event: Json }; Returns: Json }
      format_code: { Args: { n: number; prefix: string }; Returns: string }
      has_platform_access: { Args: never; Returns: boolean }
      is_admin: { Args: never; Returns: boolean }
      issue_certificate: {
        Args: { course_id: string; user_id: string }
        Returns: string
      }
      mark_purchase_paid: {
        Args: { method: string; order_id: string; payment_id: string }
        Returns: string
      }
      move_lesson: {
        Args: { p_course_id: string; p_lesson_id: string }
        Returns: undefined
      }
      reorder_lessons: {
        Args: { p_course_id: string; p_ordered_ids: string[] }
        Returns: undefined
      }
      set_lesson_free_preview: {
        Args: { p_enabled: boolean; p_lesson_id: string }
        Returns: undefined
      }
      store_phone_code: {
        Args: { p_code_hash: string; p_phone: string }
        Returns: string
      }
    }
    Enums: {
      [_ in never]: never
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const

