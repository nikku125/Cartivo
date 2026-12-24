"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { OtpVerificationStep } from "@/components/auth/OtpVerificationStep";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/components/ui/Toast";
import { createClient } from "@/lib/supabase/client";
import type { UserRole } from "@/types";

function resolvePostLoginPath(role: UserRole, nextParam: string | null): string {
  const defaultPath =
    role === "admin"
      ? "/dashboard/admin"
      : role === "seller"
      ? "/dashboard/seller"
      : "/";
  if (nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//")) {
    if (nextParam.startsWith("/dashboard/admin") && role !== "admin") {
      return defaultPath;
    }
    if (nextParam.startsWith("/dashboard/seller") && role !== "seller") {
      return defaultPath;
    }
    if (nextParam.startsWith("/dashboard/customer") && role !== "customer") {
      return defaultPath;
    }
    return nextParam;
  }
  return defaultPath;
}

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading: authLoading, refreshUser } = useAuth();
  const { showToast } = useToast();

  const nextParam = searchParams.get("next");
  const initialError = searchParams.get("error") ?? "";

  const [step, setStep] = useState<"form" | "otp">("form");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(initialError);
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false);

  const normalizedEmail = email.trim().toLowerCase();

  // If THIS tab is already authenticated and user lands on /login, redirect to their authorized home
  useEffect(() => {
    if (authLoading || !user || loading || submittingRef.current || step === "otp") {
      return;
    }
    router.replace(resolvePostLoginPath(user.role, nextParam));
  }, [authLoading, user, loading, step, nextParam, router]);

  const redirectByRole = async () => {
    const authedUser = await refreshUser();
    if (!authedUser) {
      submittingRef.current = false;
      setError("Could not load your account profile. Please try again.");
      setLoading(false);
      return;
    }
    const target = resolvePostLoginPath(authedUser.role, nextParam);
    router.replace(target);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    submittingRef.current = true;

    try {
      const supabase = createClient();

      // Clear any previous session in THIS tab only before signing into another user
      if (user && user.email.toLowerCase() !== normalizedEmail) {
        await supabase.auth.signOut({ scope: "local" });
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

      if (signInError) {
        if (signInError.message.toLowerCase().includes("email not confirmed")) {
          await supabase.auth.resend({
            type: "signup",
            email: normalizedEmail,
          });
          setLoading(false);
          submittingRef.current = false;
          setStep("otp");
          showToast(
            `Email not verified yet — we sent a fresh OTP to ${normalizedEmail}`,
            "info"
          );
          return;
        }
        setError(signInError.message);
        submittingRef.current = false;
        setLoading(false);
        return;
      }

      showToast("Signed in to Cartivo!");
      await redirectByRole();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not sign in. Please try again."
      );
      submittingRef.current = false;
      setLoading(false);
    }
  };

  if (step === "otp") {
    return (
      <OtpVerificationStep
        email={normalizedEmail}
        backLabel="Back to Sign In"
        onBack={() => {
          setStep("form");
          setError("");
        }}
        onVerified={redirectByRole}
      />
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Input
        label="Email address"
        type="email"
        required
        autoComplete="email"
        placeholder="you@gmail.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label
            htmlFor="login-password"
            className="block text-sm font-medium text-slate-800"
          >
            Password
          </label>
          <Link
            href="/forgot-password"
            className="text-xs font-semibold text-blue-700 hover:underline"
          >
            Forgot password?
          </Link>
        </div>
        <div className="relative">
          <input
            id="login-password"
            type={showPassword ? "text" : "password"}
            required
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-11 w-full rounded-xl border border-slate-200 bg-white pr-11 pl-3.5 text-sm text-slate-950 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
          />
          <button
            type="button"
            aria-label={showPassword ? "Hide password" : "Show password"}
            onClick={() => setShowPassword((prev) => !prev)}
            className="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400 hover:text-slate-700"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {error && (
        <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
          {error}
        </p>
      )}

      <Button type="submit" size="lg" className="w-full" disabled={loading}>
        {loading ? "Signing in..." : "Sign In to Cartivo"}
      </Button>

      <p className="pt-1 text-center text-xs text-slate-500">
        Customers and Sellers are automatically routed to their authorized
        dashboard after sign in.
      </p>
    </form>
  );
}
