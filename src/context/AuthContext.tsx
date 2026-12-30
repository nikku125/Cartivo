"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { clearTabAuthStorage, createClient } from "@/lib/supabase/client";
import type { UserRole } from "@/types";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  phone?: string;
  storeName?: string;
  avatarUrl?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  refreshUser: () => Promise<AuthUser | null>;
  ensureSession: () => Promise<AuthUser | null>;
  signOut: () => Promise<void>;
  updateProfile: (patch: { name?: string; storeName?: string }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/**
 * Strictly per-tab authentication provider backed by window.sessionStorage.
 * Deterministic single-flight verification guarantees:
 *   - No INITIAL_SESSION vs refreshUser race condition.
 *   - Authenticated Seller/Admin/Customer tabs NEVER bounce to /login and back.
 *   - Tab 1 (Customer), Tab 2 (Seller), and Tab 3 (Admin) stay logged in independently.
 *   - Logging out uses scope: 'local' so other tabs remain signed in.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const reqIdRef = useRef(0);
  const userRef = useRef<AuthUser | null>(null);
  const initPromiseRef = useRef<Promise<AuthUser | null> | null>(null);

  const commitUser = useCallback((next: AuthUser | null) => {
    const prev = userRef.current;
    if (
      prev &&
      next &&
      prev.id === next.id &&
      prev.email === next.email &&
      prev.name === next.name &&
      prev.role === next.role &&
      prev.phone === next.phone &&
      prev.storeName === next.storeName &&
      prev.avatarUrl === next.avatarUrl
    ) {
      return prev;
    }
    userRef.current = next;
    setUser(next);
    return next;
  }, []);

  const loadUserProfile = useCallback(
    async (userId: string, email: string): Promise<AuthUser | null> => {
      const currentReqId = ++reqIdRef.current;
      const supabase = createClient();

      // Retry once on transient network blip before giving up
      let profile: {
        full_name: string | null;
        role: string;
        phone: string | null;
        store_name: string | null;
        avatar_url: string | null;
      } | null = null;
      let queryError: unknown = null;

      for (let attempt = 0; attempt < 2; attempt++) {
        const res = await supabase
          .from("profiles")
          .select("full_name, role, phone, store_name, avatar_url")
          .eq("id", userId)
          .maybeSingle();
        if (!res.error) {
          profile = res.data;
          queryError = null;
          break;
        }
        queryError = res.error;
        if (attempt === 0) {
          await new Promise((r) => window.setTimeout(r, 350));
        }
      }

      // If a newer auth verification superseded this one, keep existing state untouched
      if (currentReqId !== reqIdRef.current) {
        return userRef.current;
      }

      // Never sign the user out on a transient network error
      if (queryError) {
        return userRef.current?.id === userId ? userRef.current : null;
      }

      if (
        !profile ||
        (profile.role !== "customer" &&
          profile.role !== "seller" &&
          profile.role !== "admin")
      ) {
        return commitUser(null);
      }

      return commitUser({
        id: userId,
        email,
        name: profile.full_name?.trim() || email.split("@")[0],
        role: profile.role,
        phone: profile.phone || undefined,
        storeName: profile.store_name || undefined,
        avatarUrl: profile.avatar_url || undefined,
      });
    },
    [commitUser]
  );

  const verifyCurrentTabSession = useCallback(async (): Promise<AuthUser | null> => {
    const supabase = createClient();

    // Fast local check first: if this tab genuinely has NO session in sessionStorage, stop immediately
    const {
      data: { session: localSession },
    } = await supabase.auth.getSession();

    if (!localSession?.user?.email) {
      reqIdRef.current += 1;
      clearTabAuthStorage();
      commitUser(null);
      return null;
    }

    // Proactively refresh if expiring within 60 seconds
    const nowSec = Math.floor(Date.now() / 1000);
    let activeSession = localSession;
    if (localSession.expires_at && localSession.expires_at <= nowSec + 60) {
      const { data: refreshed, error: refreshErr } =
        await supabase.auth.refreshSession();
      if (refreshErr || !refreshed.session?.user?.email) {
        reqIdRef.current += 1;
        await supabase.auth.signOut({ scope: "local" });
        clearTabAuthStorage();
        commitUser(null);
        return null;
      }
      activeSession = refreshed.session;
    }

    // Server-verify the JWT with Supabase Auth
    const {
      data: { user: authUser },
      error,
    } = await supabase.auth.getUser();

    if (error) {
      const isAuthInvalid =
        error.name === "AuthSessionMissingError" ||
        error.status === 401 ||
        error.status === 403 ||
        /invalid jwt|session.*missing|refresh.*token|token.*expired|user.*not found/i.test(
          error.message
        );

      if (isAuthInvalid) {
        reqIdRef.current += 1;
        await supabase.auth.signOut({ scope: "local" });
        clearTabAuthStorage();
        commitUser(null);
        return null;
      }
      // Transient network error while tab has a local session -> load profile using activeSession user
      return await loadUserProfile(
        activeSession.user.id,
        activeSession.user.email!
      );
    }

    if (!authUser?.email) {
      reqIdRef.current += 1;
      clearTabAuthStorage();
      commitUser(null);
      return null;
    }

    return await loadUserProfile(authUser.id, authUser.email);
  }, [commitUser, loadUserProfile]);

  const refreshUser = useCallback(async (): Promise<AuthUser | null> => {
    try {
      const promise = verifyCurrentTabSession();
      initPromiseRef.current = promise;
      return await promise;
    } finally {
      setLoading(false);
    }
  }, [verifyCurrentTabSession]);

  // Guarantees callers (e.g. Buy Now) have a verified, unexpired session before proceeding
  const ensureSession = useCallback(async (): Promise<AuthUser | null> => {
    if (initPromiseRef.current) {
      await initPromiseRef.current;
    }
    const supabase = createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.user?.email) {
      clearTabAuthStorage();
      commitUser(null);
      return null;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (session.expires_at && session.expires_at <= nowSec + 60) {
      return await refreshUser();
    }

    if (userRef.current && userRef.current.id === session.user.id) {
      return userRef.current;
    }

    return await refreshUser();
  }, [commitUser, refreshUser]);

  useEffect(() => {
    let active = true;
    const supabase = createClient();

    // Single deterministic startup check — never races with INITIAL_SESSION
    const boot = verifyCurrentTabSession();
    initPromiseRef.current = boot;
    void boot.finally(() => {
      if (active) setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;

      // Ignore INITIAL_SESSION (handled deterministically by `boot` above)
      if (event === "INITIAL_SESSION") {
        return;
      }

      if (event === "SIGNED_OUT") {
        reqIdRef.current += 1;
        window.setTimeout(() => {
          if (!active) return;
          commitUser(null);
          setLoading(false);
        }, 0);
        return;
      }

      if (
        session?.user?.email &&
        (event === "SIGNED_IN" ||
          event === "USER_UPDATED" ||
          event === "TOKEN_REFRESHED")
      ) {
        const { id, email } = session.user;
        window.setTimeout(() => {
          if (!active) return;
          // For TOKEN_REFRESHED on the SAME user, never disturb loading/user state
          if (event === "TOKEN_REFRESHED" && userRef.current?.id === id) {
            return;
          }
          void loadUserProfile(id, email);
        }, 0);
      }
    });

    // Re-verify expired tokens on bfcache restore (Back/Forward) or when tab returns to focus
    const handleVisibilityOrPageShow = () => {
      if (document.visibilityState === "visible") {
        void verifyCurrentTabSession();
      }
    };
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        void verifyCurrentTabSession();
      }
    };
    window.addEventListener("pageshow", handlePageShow);
    document.addEventListener("visibilitychange", handleVisibilityOrPageShow);

    return () => {
      active = false;
      subscription.unsubscribe();
      window.removeEventListener("pageshow", handlePageShow);
      document.removeEventListener("visibilitychange", handleVisibilityOrPageShow);
    };
  }, [verifyCurrentTabSession, loadUserProfile, commitUser]);

  const signOut = useCallback(async () => {
    reqIdRef.current += 1;
    const supabase = createClient();
    await supabase.auth.signOut({ scope: "local" });
    clearTabAuthStorage();
    commitUser(null);
  }, [commitUser]);

  const updateProfile = useCallback(
    async (patch: { name?: string; storeName?: string }) => {
      const current = userRef.current;
      if (!current) return;
      const supabase = createClient();
      const { error } = await supabase
        .from("profiles")
        .update({
          ...(patch.name !== undefined ? { full_name: patch.name } : {}),
          ...(patch.storeName !== undefined
            ? { store_name: patch.storeName }
            : {}),
        })
        .eq("id", current.id);

      if (error) return;

      commitUser({
        ...current,
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.storeName !== undefined ? { storeName: patch.storeName } : {}),
      });
    },
    [commitUser]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        refreshUser,
        ensureSession,
        signOut,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
