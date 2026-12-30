"use client";

import { useEffect } from "react";

const RELOAD_GUARD_KEY = "cartivo_chunk_reload_at";
const RELOAD_COOLDOWN_MS = 15_000;

function isStaleChunkError(message: string): boolean {
  return (
    /ChunkLoadError/i.test(message) ||
    /Loading chunk [\w-]+ failed/i.test(message) ||
    /Failed to fetch dynamically imported module/i.test(message) ||
    /Importing a module script failed/i.test(message) ||
    /Failed to find Server Action/i.test(message) ||
    /__webpack_modules__\[moduleId\] is not a function/i.test(message)
  );
}

function recoverFromStaleDeployment() {
  try {
    const lastReloadRaw = window.sessionStorage.getItem(RELOAD_GUARD_KEY);
    const lastReload = lastReloadRaw ? Number(lastReloadRaw) : 0;
    const now = Date.now();
    // Guard against infinite reload loops
    if (Number.isFinite(lastReload) && now - lastReload < RELOAD_COOLDOWN_MS) {
      return;
    }
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
    window.location.reload();
  } catch {
    // Fallback if sessionStorage is unavailable
    window.location.reload();
  }
}

/**
 * Recovers returning browser tabs automatically when a new Vercel deployment
 * invalidates older hashed JS chunks or RSC modules.
 */
export function ChunkErrorRecovery() {
  useEffect(() => {
    const handleError = (event: ErrorEvent) => {
      const msg = event.message || event.error?.message || "";
      if (msg && isStaleChunkError(msg)) {
        recoverFromStaleDeployment();
      }
    };

    const handleRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      const msg =
        typeof reason === "string"
          ? reason
          : reason instanceof Error
          ? `${reason.name}: ${reason.message}`
          : "";
      if (msg && isStaleChunkError(msg)) {
        recoverFromStaleDeployment();
      }
    };

    window.addEventListener("error", handleError);
    window.addEventListener("unhandledrejection", handleRejection);
    return () => {
      window.removeEventListener("error", handleError);
      window.removeEventListener("unhandledrejection", handleRejection);
    };
  }, []);

  return null;
}
