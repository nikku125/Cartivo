import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "@/lib/supabase/config";
import type { Database } from "@/types/database";

export const TAB_AUTH_STORAGE_KEY = "cartivo-tab-auth-v1";

function isValidStoredSession(raw: string): boolean {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return false;
    const obj = parsed as { access_token?: unknown; refresh_token?: unknown };
    return (
      (typeof obj.access_token === "string" && obj.access_token.length > 0) ||
      (typeof obj.refresh_token === "string" && obj.refresh_token.length > 0)
    );
  } catch {
    return false;
  }
}

export function clearTabAuthStorage(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(TAB_AUTH_STORAGE_KEY);
    // Also remove PKCE verifier keys left behind by interrupted auth flows
    window.sessionStorage.removeItem(`${TAB_AUTH_STORAGE_KEY}-code-verifier`);
  } catch {
    // Ignore errors
  }
}

export function hasLocalTabSession(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.sessionStorage.getItem(TAB_AUTH_STORAGE_KEY);
    if (!raw) return false;
    if (!isValidStoredSession(raw)) {
      clearTabAuthStorage();
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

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
      const value = window.sessionStorage.getItem(key);
      if (value && key === TAB_AUTH_STORAGE_KEY && !isValidStoredSession(value)) {
        window.sessionStorage.removeItem(key);
        return null;
      }
      return value;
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
 * Returns the current tab's verified, unexpired access token for Next.js API requests.
 * Proactively refreshes if expiring within 60 seconds and clears dead sessions.
 */
export async function getTabAccessToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  const supabase = createClient();
  const { data } = await supabase.auth.getSession();
  const session = data.session;
  if (!session) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (session.expires_at && session.expires_at <= nowSec + 60) {
    const { data: refreshed, error } = await supabase.auth.refreshSession();
    if (error || !refreshed.session) {
      await supabase.auth.signOut({ scope: "local" });
      clearTabAuthStorage();
      return null;
    }
    return refreshed.session.access_token;
  }

  return session.access_token;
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
