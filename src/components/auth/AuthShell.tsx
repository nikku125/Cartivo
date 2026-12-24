import type { ReactNode } from "react";
import Link from "next/link";
import { ShieldCheck, Store, Truck } from "lucide-react";
import { Logo } from "@/components/ui/Logo";

interface AuthShellProps {
  title: string;
  subtitle: string;
  footerText: string;
  footerLinkLabel: string;
  footerLinkHref: string;
  children: ReactNode;
}

export function AuthShell({
  title,
  subtitle,
  footerText,
  footerLinkLabel,
  footerLinkHref,
  children,
}: AuthShellProps) {
  return (
    <div className="grid min-h-[calc(100vh-100px)] lg:grid-cols-12">
      {/* Left Form Panel */}
      <div className="flex flex-col justify-between bg-white px-6 py-10 sm:px-10 lg:col-span-6 lg:px-16">
        <div className="mx-auto w-full max-w-md space-y-8 my-auto">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-950">
              {title}
            </h1>
            <p className="mt-2 text-sm text-slate-500">{subtitle}</p>
          </div>

          {children}

          <p className="text-center text-sm text-slate-500">
            {footerText}{" "}
            <Link
              href={footerLinkHref}
              className="font-semibold text-blue-700 hover:underline"
            >
              {footerLinkLabel}
            </Link>
          </p>
        </div>
      </div>

      {/* Right Brand Panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-slate-950 p-12 text-white lg:col-span-6 lg:flex">
        <img
          src="/images/hero-marketplace.png"
          alt="Cartivo curated collection"
          className="absolute inset-0 h-full w-full object-cover opacity-25"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/70 to-slate-950/40"
        />

        <div className="relative z-10">
          <Logo inverted />
        </div>

        <div className="relative z-10 space-y-6 max-w-md">
          <h2 className="text-3xl font-bold tracking-tight leading-tight">
            One account for shopping and selling across the Cartivo marketplace.
          </h2>
          <div className="space-y-4 text-sm text-slate-300">
            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10">
                <ShieldCheck className="h-4 w-4 text-blue-400" />
              </div>
              <p>Verified seller storefronts with buyer purchase protection.</p>
            </div>
            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10">
                <Truck className="h-4 w-4 text-emerald-400" />
              </div>
              <p>Real-time order tracking across multiple independent brands.</p>
            </div>
            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10">
                <Store className="h-4 w-4 text-amber-400" />
              </div>
              <p>Dedicated seller portal to manage products, pricing, and payouts.</p>
            </div>
          </div>
        </div>

        <p className="relative z-10 text-xs text-slate-400">
          Ready for Supabase Auth integration (Email, OAuth &amp; Role-Based Access).
        </p>
      </div>
    </div>
  );
}
