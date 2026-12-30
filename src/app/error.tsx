"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";

const RELOAD_GUARD_KEY = "cartivo_chunk_reload_at";

function isStaleChunkError(error: Error): boolean {
  const msg = `${error.name} ${error.message}`;
  return (
    /ChunkLoadError/i.test(msg) ||
    /Loading chunk [\w-]+ failed/i.test(msg) ||
    /Failed to fetch dynamically imported module/i.test(msg) ||
    /Importing a module script failed/i.test(msg) ||
    /Failed to find Server Action/i.test(msg)
  );
}

export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    if (!isStaleChunkError(error)) return;
    try {
      const last = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) ?? "0");
      if (Date.now() - last > 15_000) {
        window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
        window.location.reload();
      }
    } catch {
      window.location.reload();
    }
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-4 py-16 text-center">
      <h1 className="text-xl font-bold text-slate-950">Something went wrong</h1>
      <p className="mt-2 text-sm text-slate-500">
        A newer version of Cartivo may have been deployed, or the connection was interrupted.
      </p>
      <div className="mt-6 flex items-center gap-3">
        <button
          type="button"
          onClick={() => {
            if (isStaleChunkError(error)) {
              window.location.reload();
            } else {
              reset();
            }
          }}
          className="inline-flex h-10 items-center gap-2 rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white hover:bg-slate-800"
        >
          <RefreshCw className="h-4 w-4" />
          Reload Page
        </button>
        <Link
          href="/"
          className="inline-flex h-10 items-center rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-900 hover:bg-slate-50"
        >
          Home
        </Link>
      </div>
    </div>
  );
}
