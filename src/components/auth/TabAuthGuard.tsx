"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useAuth, type AuthUser } from "@/context/AuthContext";
import type { UserRole } from "@/types";

const TAB_AUTH_STORAGE_KEY = "cartivo-tab-auth-v1";

interface TabAuthGuardProps {
  requiredRole?: UserRole;
  children: (user: AuthUser) => ReactNode;
}

function getRoleHome(role: UserRole): string {
  if (role === "admin") return "/dashboard/admin";
  if (role === "seller") return "/dashboard/seller";
  return "/";
}

function hasLocalTabSession(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return Boolean(window.sessionStorage.getItem(TAB_AUTH_STORAGE_KEY));
  } catch {
    return false;
  }
}

/**
 * Protects routes using THIS tab's isolated sessionStorage Supabase JWT.
 * Never redirects to /login while this tab still holds a session waiting for verification.
 */
export function TabAuthGuard({ requiredRole, children }: TabAuthGuardProps) {
  const { user, loading, refreshUser } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (loading) return;

    if (!user) {
      // Safety net: if sessionStorage still has a session (e.g. after transient network blip),
      // re-verify instead of bouncing an authenticated tab to "Sign In | Cartivo"!
      if (hasLocalTabSession()) {
        void refreshUser();
        return;
      }
      const fullPath =
        typeof window !== "undefined"
          ? `${pathname}${window.location.search}`
          : pathname;
      router.replace(`/login?next=${encodeURIComponent(fullPath)}`);
      return;
    }

    if (requiredRole && user.role !== requiredRole) {
      router.replace(getRoleHome(user.role));
    }
  }, [loading, user, requiredRole, pathname, router, refreshUser]);

  if (loading || !user || (requiredRole && user.role !== requiredRole)) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 bg-[#f7f7f5] px-4">
        <Loader2 className="h-7 w-7 animate-spin text-slate-400" />
        <p className="text-xs font-medium text-slate-500">
          Verifying tab session...
        </p>
      </div>
    );
  }

  return <>{children(user)}</>;
}
