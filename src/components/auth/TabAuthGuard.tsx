"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useAuth, type AuthUser } from "@/context/AuthContext";
import {
  clearTabAuthStorage,
  hasLocalTabSession,
} from "@/lib/supabase/client";
import type { UserRole } from "@/types";

interface TabAuthGuardProps {
  requiredRole?: UserRole;
  children: (user: AuthUser) => ReactNode;
}

function getRoleHome(role: UserRole): string {
  if (role === "admin") return "/dashboard/admin";
  if (role === "seller") return "/dashboard/seller";
  return "/";
}

/**
 * Protects routes using THIS tab's isolated sessionStorage Supabase JWT.
 * Re-verifies a stale local session at most ONCE before clearing it and
 * redirecting to /login — prevents infinite "Verifying tab session..." loops.
 */
export function TabAuthGuard({ requiredRole, children }: TabAuthGuardProps) {
  const { user, loading, refreshUser } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const reverifyAttemptedRef = useRef(false);

  useEffect(() => {
    if (user) {
      reverifyAttemptedRef.current = false;
    }
  }, [user]);

  useEffect(() => {
    if (loading) return;

    if (!user) {
      if (hasLocalTabSession() && !reverifyAttemptedRef.current) {
        reverifyAttemptedRef.current = true;
        void refreshUser().then((verified) => {
          if (!verified) {
            clearTabAuthStorage();
            const fullPath =
              typeof window !== "undefined"
                ? `${pathname}${window.location.search}`
                : pathname;
            router.replace(`/login?next=${encodeURIComponent(fullPath)}`);
          }
        });
        return;
      }

      // Clear any dead/corrupt token left in sessionStorage before redirecting
      clearTabAuthStorage();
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
