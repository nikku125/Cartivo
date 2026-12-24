import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "@/lib/supabase/config";
import type { Database } from "@/types/database";

const TAB_AUTH_STORAGE_KEY = "cartivo-tab-auth-v1";

/**
 * Per-tab storage adapter backed strictly by window.sessionStorage.
 * By HTML5 spec, sessionStorage is isolated per browser tab:
 *   - Survives page refresh (F5 / Ctrl+R) in the SAME tab.
 *   - NEVER shared with other tabs in the same browser profile.
 *   - Cleared automatically when that tab closes.
 */
const tabSessionStorage = {
  getItem(key: string): string | null {
    if (typeof window === "undefined") return null;
    try {
      return window.sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key: string, value: string): void {
    if (typeof window === "undefined") return;
    try {
      window.sessionStorage.setItem(key, value);
    } catch {
      // Ignore quota / privacy mode errors
    }
  },
  removeItem(key: string): void {
    if (typeof window === "undefined") return;
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      // Ignore errors
    }
  },
};

let browserClient: SupabaseClient<Database> | null = null;

/**
 * Returns the single Supabase client for THIS browser tab.
 * Stores its JWT session strictly in window.sessionStorage (never shared cookies or localStorage).
 */
export function createClient(): SupabaseClient<Database> {
  if (typeof window === "undefined") {
    const { url, publishableKey } = getSupabaseConfig();
    return createSupabaseClient<Database>(url, publishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }

  if (!browserClient) {
    const { url, publishableKey } = getSupabaseConfig();
    browserClient = createSupabaseClient<Database>(url, publishableKey, {
      auth: {
        storage: tabSessionStorage,
        storageKey: TAB_AUTH_STORAGE_KEY,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "pkce",
      },
    });
  }

  return browserClient;
}

/**
 * Returns the current tab's verified access token for attaching to Next.js API requests.
 */
export async function getTabAccessToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  const supabase = createClient();
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

/**
 * Authenticated fetch helper that sends THIS tab's Supabase JWT via Authorization header.
 * Ensures concurrent API requests from Tab 1 (Customer) and Tab 2 (Seller) always
 * execute under their own distinct user identities on the server and in Postgres RLS.
 */
export async function tabFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const token = await getTabAccessToken();
  const headers = new Headers(init.headers);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  return fetch(input, {
    ...init,
    headers,
    cache: init.cache ?? "no-store",
  });
}
