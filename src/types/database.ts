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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      cart_items: {
        Row: {
          cart_id: string
          created_at: string
          id: string
          product_id: string
          quantity: number
          selected_variants: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cart_id: string
          created_at?: string
          id?: string
          product_id: string
          quantity: number
          selected_variants?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          cart_id?: string
          created_at?: string
          id?: string
          product_id?: string
          quantity?: number
          selected_variants?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cart_items_cart_id_fkey"
            columns: ["cart_id"]
            isOneToOne: false
            referencedRelation: "carts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cart_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      carts: {
        Row: {
          created_at: string
          id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "carts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          created_at: string
          description: string | null
          id: string
          image_url: string | null
          is_active: boolean
          name: string
          parent_id: string | null
          slug: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          name: string
          parent_id?: string | null
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          name?: string
          parent_id?: string | null
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          commission_amount: number
          commission_rate: number
          commission_rule_id: string | null
          created_at: string
          earnings_status: string
          fulfillment_status: string
          id: string
          line_total: number
          order_id: string
          payout_id: string | null
          product_id: string | null
          product_image: string | null
          product_name: string
          quantity: number
          selected_variants: NonNullable<Json>
          seller_earnings: number
          seller_id: string
          stock_restored_at: string | null
          unit_price: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          commission_amount?: number
          commission_rate?: number
          commission_rule_id?: string | null
          created_at?: string
          earnings_status?: string
          fulfillment_status?: string
          id?: string
          line_total: number
          order_id: string
          payout_id?: string | null
          product_id?: string | null
          product_image?: string | null
          product_name: string
          quantity: number
          selected_variants?: NonNullable<Json>
          seller_earnings?: number
          seller_id: string
          stock_restored_at?: string | null
          unit_price: number
          updated_at?: string
        }
        Update: {
          commission_amount?: number
          commission_rate?: number
          commission_rule_id?: string | null
          created_at?: string
          earnings_status?: string
          fulfillment_status?: string
          id?: string
          line_total?: number
          order_id?: string
          payout_id?: string | null
          product_id?: string | null
          product_image?: string | null
          product_name?: string
          quantity?: number
          selected_variants?: NonNullable<Json>
          seller_earnings?: number
          seller_id?: string
          stock_restored_at?: string | null
          unit_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_items_commission_rule_id_fkey"
            columns: ["commission_rule_id"]
            isOneToOne: false
            referencedRelation: "platform_commissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_payout_id_fkey"
            columns: ["payout_id"]
            isOneToOne: false
            referencedRelation: "seller_payouts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          archive_reason: string | null
          archived_at: string | null
          archived_by: string | null
          cod_collected_at: string | null
          created_at: string
          currency: string
          customer_id: string
          discount_amount: number
          id: string
          idempotency_key: string | null
          notes: string | null
          order_number: string
          paid_at: string | null
          payment_method: string
          payment_status: string
          shipping_address: NonNullable<Json>
          shipping_amount: number
          shipping_email: string
          shipping_name: string
          shipping_phone: string | null
          status: string
          subtotal: number
          tax_amount: number
          total_amount: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archive_reason?: string | null
          archived_at?: string | null
          archived_by?: string | null
          cod_collected_at?: string | null
          created_at?: string
          currency?: string
          customer_id: string
          discount_amount?: number
          id?: string
          idempotency_key?: string | null
          notes?: string | null
          order_number: string
          paid_at?: string | null
          payment_method?: string
          payment_status?: string
          shipping_address: NonNullable<Json>
          shipping_amount?: number
          shipping_email: string
          shipping_name: string
          shipping_phone?: string | null
          status?: string
          subtotal: number
          tax_amount?: number
          total_amount: number
          updated_at?: string
        }
        Update: {
          archive_reason?: string | null
          archived_at?: string | null
          archived_by?: string | null
          cod_collected_at?: string | null
          created_at?: string
          currency?: string
          customer_id?: string
          discount_amount?: number
          id?: string
          idempotency_key?: string | null
          notes?: string | null
          order_number?: string
          paid_at?: string | null
          payment_method?: string
          payment_status?: string
          shipping_address?: NonNullable<Json>
          shipping_amount?: number
          shipping_email?: string
          shipping_name?: string
          shipping_phone?: string | null
          status?: string
          subtotal?: number
          tax_amount?: number
          total_amount?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          amount_minor: number
          captured_at: string | null
          created_at: string
          currency: string
          customer_id: string
          exchange_rate: number
          failure_reason: string | null
          id: string
          idempotency_key: string | null
          metadata: NonNullable<Json>
          order_currency: string
          order_id: string
          order_total_amount: number
          payment_method: string
          provider: string
          razorpay_event_id: string | null
          razorpay_order_id: string | null
          razorpay_payment_id: string | null
          status: string
          updated_at: string
          upi_vpa_masked: string | null
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          amount_minor: number
          captured_at?: string | null
          created_at?: string
          currency?: string
          customer_id: string
          exchange_rate?: number
          failure_reason?: string | null
          id?: string
          idempotency_key?: string | null
          metadata?: NonNullable<Json>
          order_currency?: string
          order_id: string
          order_total_amount: number
          payment_method: string
          provider: string
          razorpay_event_id?: string | null
          razorpay_order_id?: string | null
          razorpay_payment_id?: string | null
          status?: string
          updated_at?: string
          upi_vpa_masked?: string | null
          verified_at?: string | null
        }
        Update: {
          amount?: number
          amount_minor?: number
          captured_at?: string | null
          created_at?: string
          currency?: string
          customer_id?: string
          exchange_rate?: number
          failure_reason?: string | null
          id?: string
          idempotency_key?: string | null
          metadata?: NonNullable<Json>
          order_currency?: string
          order_id?: string
          order_total_amount?: number
          payment_method?: string
          provider?: string
          razorpay_event_id?: string | null
          razorpay_order_id?: string | null
          razorpay_payment_id?: string | null
          status?: string
          updated_at?: string
          upi_vpa_masked?: string | null
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_commissions: {
        Row: {
          category_id: string | null
          commission_rate: number
          created_at: string
          effective_from: string
          id: string
          is_active: boolean
          name: string
          notes: string | null
          scope: string
          seller_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          commission_rate: number
          created_at?: string
          effective_from?: string
          id?: string
          is_active?: boolean
          name: string
          notes?: string | null
          scope?: string
          seller_id?: string | null
          updated_at?: string
        }
        Update: {
          category_id?: string | null
          commission_rate?: number
          created_at?: string
          effective_from?: string
          id?: string
          is_active?: boolean
          name?: string
          notes?: string | null
          scope?: string
          seller_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_commissions_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_commissions_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          category_id: string | null
          compare_at_price: number | null
          created_at: string
          currency: string
          description: string | null
          id: string
          images: NonNullable<Json>
          is_active: boolean
          is_featured: boolean
          name: string
          price: number
          rating: number
          review_count: number
          seller_id: string
          short_description: string | null
          sku: string | null
          slug: string
          specs: NonNullable<Json>
          stock_quantity: number
          updated_at: string
          variants: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          compare_at_price?: number | null
          created_at?: string
          currency?: string
          description?: string | null
          id?: string
          images?: NonNullable<Json>
          is_active?: boolean
          is_featured?: boolean
          name: string
          price: number
          rating?: number
          review_count?: number
          seller_id: string
          short_description?: string | null
          sku?: string | null
          slug: string
          specs?: NonNullable<Json>
          stock_quantity?: number
          updated_at?: string
          variants?: NonNullable<Json>
        }
        Update: {
          category_id?: string | null
          compare_at_price?: number | null
          created_at?: string
          currency?: string
          description?: string | null
          id?: string
          images?: NonNullable<Json>
          is_active?: boolean
          is_featured?: boolean
          name?: string
          price?: number
          rating?: number
          review_count?: number
          seller_id?: string
          short_description?: string | null
          sku?: string | null
          slug?: string
          specs?: NonNullable<Json>
          stock_quantity?: number
          updated_at?: string
          variants?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          bio: string | null
          created_at: string
          date_of_birth: string | null
          email: string
          full_name: string | null
          gender: string | null
          id: string
          is_verified_seller: boolean
          phone: string | null
          role: string
          store_description: string | null
          store_name: string | null
          store_slug: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          date_of_birth?: string | null
          email: string
          full_name?: string | null
          gender?: string | null
          id: string
          is_verified_seller?: boolean
          phone?: string | null
          role?: string
          store_description?: string | null
          store_name?: string | null
          store_slug?: string | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          date_of_birth?: string | null
          email?: string
          full_name?: string | null
          gender?: string | null
          id?: string
          is_verified_seller?: boolean
          phone?: string | null
          role?: string
          store_description?: string | null
          store_name?: string | null
          store_slug?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      seller_payment_methods: {
        Row: {
          account_holder_name: string | null
          account_number_encrypted: string | null
          account_number_last4: string | null
          bank_name: string | null
          created_at: string
          id: string
          ifsc_code: string | null
          is_active: boolean
          is_default: boolean
          is_verified: boolean
          label: string | null
          method_type: string
          razorpay_contact_id: string | null
          razorpay_fund_account_id: string | null
          seller_id: string
          updated_at: string
          upi_id: string | null
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          account_holder_name?: string | null
          account_number_encrypted?: string | null
          account_number_last4?: string | null
          bank_name?: string | null
          created_at?: string
          id?: string
          ifsc_code?: string | null
          is_active?: boolean
          is_default?: boolean
          is_verified?: boolean
          label?: string | null
          method_type: string
          razorpay_contact_id?: string | null
          razorpay_fund_account_id?: string | null
          seller_id: string
          updated_at?: string
          upi_id?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          account_holder_name?: string | null
          account_number_encrypted?: string | null
          account_number_last4?: string | null
          bank_name?: string | null
          created_at?: string
          id?: string
          ifsc_code?: string | null
          is_active?: boolean
          is_default?: boolean
          is_verified?: boolean
          label?: string | null
          method_type?: string
          razorpay_contact_id?: string | null
          razorpay_fund_account_id?: string | null
          seller_id?: string
          updated_at?: string
          upi_id?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "seller_payment_methods_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      seller_payouts: {
        Row: {
          amount: number
          completed_at: string | null
          created_at: string
          currency: string
          destination_snapshot: NonNullable<Json>
          failure_reason: string | null
          id: string
          idempotency_key: string | null
          notes: string | null
          payment_method_id: string | null
          payout_mode: string
          payout_number: string
          processed_at: string | null
          razorpay_payout_id: string | null
          razorpay_transfer_id: string | null
          requested_at: string
          seller_id: string
          status: string
          updated_at: string
          utr_number: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          completed_at?: string | null
          created_at?: string
          currency?: string
          destination_snapshot?: NonNullable<Json>
          failure_reason?: string | null
          id?: string
          idempotency_key?: string | null
          notes?: string | null
          payment_method_id?: string | null
          payout_mode?: string
          payout_number: string
          processed_at?: string | null
          razorpay_payout_id?: string | null
          razorpay_transfer_id?: string | null
          requested_at?: string
          seller_id: string
          status?: string
          updated_at?: string
          utr_number?: string | null
          verified_by?: string | null
        }
        Update: {
          amount?: number
          completed_at?: string | null
          created_at?: string
          currency?: string
          destination_snapshot?: NonNullable<Json>
          failure_reason?: string | null
          id?: string
          idempotency_key?: string | null
          notes?: string | null
          payment_method_id?: string | null
          payout_mode?: string
          payout_number?: string
          processed_at?: string | null
          razorpay_payout_id?: string | null
          razorpay_transfer_id?: string | null
          requested_at?: string
          seller_id?: string
          status?: string
          updated_at?: string
          utr_number?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "seller_payouts_payment_method_id_fkey"
            columns: ["payment_method_id"]
            isOneToOne: false
            referencedRelation: "seller_payment_methods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "seller_payouts_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      wishlists: {
        Row: {
          created_at: string
          id: string
          product_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          product_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          product_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wishlists_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wishlists_user_id_fkey"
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
      admin_archive_order: {
        Args: { p_order_id: string; p_reason?: string }
        Returns: Json
      }
      admin_cancel_order: {
        Args: { p_order_id: string; p_reason?: string }
        Returns: Json
      }
      admin_confirm_cod_refund: {
        Args: { p_order_id: string; p_reason?: string; p_refund_reference: string }
        Returns: Json
      }
      admin_delete_order: { Args: { p_order_id: string }; Returns: Json }
      admin_delete_product: { Args: { p_product_id: string }; Returns: Json }
      admin_mark_cod_collected: { Args: { p_order_id: string }; Returns: Json }
      admin_refund_order: {
        Args: { p_order_id: string; p_reason?: string }
        Returns: Json
      }
      admin_toggle_product_active: {
        Args: { p_is_active: boolean; p_product_id: string }
        Returns: Json
      }
      admin_toggle_seller_verified: {
        Args: { p_seller_id: string; p_verified: boolean }
        Returns: Json
      }
      admin_update_global_commission: {
        Args: { p_notes?: string; p_rate: number }
        Returns: Json
      }
      admin_update_payout_status: {
        Args: {
          p_failure_reason?: string
          p_next_status: string
          p_payout_id: string
          p_utr_number?: string
        }
        Returns: Json
      }
      admin_verify_seller_payout_method: {
        Args: { p_method_id: string; p_verified: boolean }
        Returns: Json
      }
      attach_razorpay_order: {
        Args: {
          p_amount_minor: number
          p_currency: string
          p_exchange_rate: number
          p_order_id: string
          p_razorpay_order_id: string
        }
        Returns: Json
      }
      cancel_order: {
        Args: { p_order_id: string; p_reason?: string }
        Returns: Json
      }
      get_public_sellers: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          id: string
          is_verified_seller: boolean
          store_description: string
          store_name: string
          store_slug: string
        }[]
      }
      get_seller_payout_summary: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      mark_cod_order_collected: {
        Args: { p_order_id: string; p_verified_by?: string }
        Returns: Json
      }
      mark_order_payment_failed: {
        Args: {
          p_event_id?: string
          p_razorpay_order_id: string
          p_reason?: string
        }
        Returns: Json
      }
      mark_order_payment_verified: {
        Args: {
          p_currency: string
          p_event_id?: string
          p_metadata?: Json
          p_paid_amount_minor: number
          p_razorpay_order_id: string
          p_razorpay_payment_id: string
          p_upi_vpa_masked?: string
        }
        Returns: Json
      }
      mark_razorpay_refund_confirmed: {
        Args: {
          p_event_id?: string
          p_metadata?: Json
          p_razorpay_payment_id: string
          p_razorpay_refund_id: string
          p_refund_amount_minor?: number
        }
        Returns: Json
      }
      place_order: {
        Args: {
          p_clear_cart?: boolean
          p_idempotency_key?: string
          p_items: Json
          p_payment_method?: string
          p_promo_code?: string
          p_shipping_address: Json
          p_shipping_email: string
          p_shipping_name: string
          p_shipping_phone: string
        }
        Returns: Json
      }
      request_seller_payout: {
        Args: {
          p_amount: number
          p_idempotency_key?: string
          p_notes?: string
          p_payment_method_id: string
        }
        Returns: Json
      }
      seller_update_order_item_status: {
        Args: { p_next_status: string; p_order_item_id: string }
        Returns: Json
      }
      update_seller_payout_status: {
        Args: {
          p_failure_reason?: string
          p_next_status: string
          p_payout_id: string
          p_razorpay_payout_id?: string
          p_utr_number?: string
          p_verified_by?: string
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
    Enums: {},
  },
} as const
