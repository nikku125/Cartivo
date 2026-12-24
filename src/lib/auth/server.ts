import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { UserRole } from "@/types";

export interface ServerAuthProfile {
  id: string;
  email: string;
  fullName: string | null;
  role: UserRole;
  storeName: string | null;
  storeSlug: string | null;
}

export function getDashboardPathForRole(role: UserRole): string {
  if (role === "admin") return "/dashboard/admin";
  return role === "seller" ? "/dashboard/seller" : "/dashboard/customer";
}

export function getPostAuthPathForRole(role: UserRole): string {
  if (role === "admin") return "/dashboard/admin";
  return role === "seller" ? "/dashboard/seller" : "/";
}

export function getSafeNextPath(next: string | null | undefined, role: UserRole): string {
  const defaultPath = getPostAuthPathForRole(role);
  if (next && next.startsWith("/") && !next.startsWith("//")) {
    if (next.startsWith("/dashboard/admin") && role !== "admin") {
      return defaultPath;
    }
    if (next.startsWith("/dashboard/seller") && role !== "seller" && role !== "admin") {
      return defaultPath;
    }
    if (next.startsWith("/dashboard/customer") && role !== "customer" && role !== "admin") {
      return defaultPath;
    }
    return next;
  }
  return defaultPath;
}

/**
 * Fetches the verified authenticated user and their authoritative role
 * directly from `public.profiles` on the server (never from user_metadata).
 * Never guesses a fallback role if the profiles query fails or returns no row.
 */
export async function getServerAuthProfile(): Promise<ServerAuthProfile | null> {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user || !user.email) {
    return null;
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, store_name, store_slug")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile) {
    return null;
  }

  if (
    profile.role !== "customer" &&
    profile.role !== "seller" &&
    profile.role !== "admin"
  ) {
    return null;
  }

  return {
    id: user.id,
    email: profile.email ?? user.email,
    fullName: profile.full_name ?? null,
    role: profile.role,
    storeName: profile.store_name ?? null,
    storeSlug: profile.store_slug ?? null,
  };
}

/**
 * Enforces server-side authentication on shared protected routes (/profile, /orders, /checkout).
 */
export async function requireAuthenticated(
  currentPath?: string
): Promise<ServerAuthProfile> {
  const profile = await getServerAuthProfile();
  if (!profile) {
    const loginUrl = currentPath
      ? `/login?next=${encodeURIComponent(currentPath)}`
      : "/login";
    redirect(loginUrl);
  }
  return profile;
}

/**
 * Enforces server-side authentication and strict role-based authorization.
 * Redirects unauthenticated visitors to /login and mismatched roles to their authorized home.
 */
export async function requireRole(
  requiredRole: UserRole,
  currentPath?: string
): Promise<ServerAuthProfile> {
  const profile = await requireAuthenticated(currentPath);

  if (profile.role !== requiredRole) {
    redirect(getPostAuthPathForRole(profile.role));
  }

  return profile;
}
