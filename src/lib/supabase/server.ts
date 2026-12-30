import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient as createSupabaseJsClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { getSupabaseConfig } from "@/lib/supabase/config";
import type { Database } from "@/types/database";

type CookieToSet = { name: string; value: string; options: CookieOptions };

/**
 * Stateless, cookie-free Supabase client for PUBLIC read-only catalog data.
 * Never calls cookies(), allowing Next.js / Edge caches to safely cache public
 * storefront queries without leaking any user-specific data.
 */
export function createPublicClient(): SupabaseClient<Database> {
  const { url, publishableKey } = getSupabaseConfig();
  return createSupabaseJsClient<Database>(url, publishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export async function createClient() {
  const cookieStore = await cookies();
  const { url, publishableKey } = getSupabaseConfig();

  return createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: CookieToSet[]) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Called from a Server Component — ignored.
        }
      },
    },
  });
}

/**
 * Builds an RLS-enforced Supabase client for API route handlers using THIS tab's
 * Authorization: Bearer <jwt> header (never trusting browser-supplied user IDs or roles).
 * Verifies the JWT directly with Supabase Auth via getUser(token).
 */
export async function getRequestSupabase(request: NextRequest): Promise<{
  supabase: SupabaseClient<Database>;
  user: User | null;
  error: string | null;
}> {
  const { url, publishableKey } = getSupabaseConfig();
  const authHeader = request.headers.get("authorization") ?? "";

  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (!token) {
      const anon = createSupabaseJsClient<Database>(url, publishableKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      return { supabase: anon, user: null, error: "Empty bearer token." };
    }

    const rlsClient = createSupabaseJsClient<Database>(url, publishableKey, {
      global: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const {
      data: { user },
      error,
    } = await rlsClient.auth.getUser(token);

    if (error || !user) {
      return {
        supabase: rlsClient,
        user: null,
        error: error?.message ?? "Invalid or expired session token.",
      };
    }

    return { supabase: rlsClient, user, error: null };
  }

  // Do NOT fall back to shared browser cookies on API routes — prevents a logged-out
  // tab from silently inheriting another session's stale cookie!
  const anon = createSupabaseJsClient<Database>(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return {
    supabase: anon,
    user: null,
    error: "Missing Authorization Bearer token.",
  };
}
