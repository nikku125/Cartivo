import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

/**
 * Server-only Supabase admin client using the secret / service_role key.
 * NEVER import this module into any Client Component or expose this key in NEXT_PUBLIC_*.
 */
export function getSupabaseAdminClient(): {
  client: SupabaseClient<Database> | null;
  error: string | null;
} {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;

  if (!url || !serviceKey) {
    return {
      client: null,
      error:
        "Missing server-only SUPABASE_SERVICE_ROLE_KEY in environment variables.",
    };
  }

  return {
    client: createClient<Database>(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    }),
    error: null,
  };
}
