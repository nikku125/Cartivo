"use client";

import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ShoppingBag, Store } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { OtpVerificationStep } from "@/components/auth/OtpVerificationStep";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/components/ui/Toast";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/types";

export function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshUser } = useAuth();
  const { showToast } = useToast();

  const initialRole: UserRole =
    searchParams.get("role") === "seller" ? "seller" : "customer";

  const [step, setStep] = useState<"form" | "otp">("form");
  const [role, setRole] = useState<UserRole>(initialRole);
  const [fullName, setFullName] = useState("");
  const [storeName, setStoreName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const normalizedEmail = email.trim().toLowerCase();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!normalizedEmail) {
      setError("Please enter a valid email address.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setError("");
    setLoading(true);

    try {
      const supabase = createClient();
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            requested_role: role,
            ...(role === "seller" && storeName.trim()
              ? { store_name: storeName.trim() }
              : {}),
          },
        },
      });

      if (signUpError) {
        setError(signUpError.message);
        setLoading(false);
        return;
      }

      // Supabase returns an empty identities array when email is already registered (with Confirm Email enabled)
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setError(
          "An account with this email already exists. Please sign in or use a different Gmail address."
        );
        setLoading(false);
        return;
      }

      // If Confirm Email is enabled in Supabase, session is null until OTP is verified
      if (!data.session) {
        setLoading(false);
        setStep("otp");
        showToast(`OTP verification code sent to ${normalizedEmail}`, "info");
        return;
      }

      // Fallback when email confirmation is disabled in Supabase Auth settings
      const authedUser = await refreshUser();
      setLoading(false);
      showToast("Account created! Welcome to Cartivo.");
      router.replace(
        authedUser?.role === "admin"
          ? "/dashboard/admin"
          : authedUser?.role === "seller"
          ? "/dashboard/seller"
          : "/"
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create account. Please try again."
      );
      setLoading(false);
    }
  };

  const handleVerified = async () => {
    const authedUser = await refreshUser();
    router.replace(
      authedUser?.role === "admin"
        ? "/dashboard/admin"
        : authedUser?.role === "seller"
        ? "/dashboard/seller"
        : "/"
    );
  };

  if (step === "otp") {
    return (
      <OtpVerificationStep
        email={normalizedEmail}
        onBack={() => {
          setStep("form");
          setError("");
        }}
        onVerified={handleVerified}
      />
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Role Selector */}
      <div className="space-y-2">
        <span className="block text-sm font-medium text-slate-800">
          I want to join as a
        </span>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setRole("customer")}
            className={cn(
              "flex items-center gap-2.5 rounded-xl border p-3.5 text-left transition-all",
              role === "customer"
                ? "border-slate-950 bg-slate-950 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
            )}
          >
            <ShoppingBag className="h-4.5 w-4.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold leading-tight">Customer</p>
              <p
                className={cn(
                  "text-[11px]",
                  role === "customer" ? "text-slate-300" : "text-slate-400"
                )}
              >
                Shop &amp; track orders
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setRole("seller")}
            className={cn(
              "flex items-center gap-2.5 rounded-xl border p-3.5 text-left transition-all",
              role === "seller"
                ? "border-blue-700 bg-blue-700 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
            )}
          >
            <Store className="h-4.5 w-4.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold leading-tight">Seller</p>
              <p
                className={cn(
                  "text-[11px]",
                  role === "seller" ? "text-blue-100" : "text-slate-400"
                )}
              >
                Open a storefront
              </p>
            </div>
          </button>
        </div>
      </div>

      <Input
        label="Full name"
        required
        placeholder="Alex Rivera"
        value={fullName}
        onChange={(e) => setFullName(e.target.value)}
      />

      {role === "seller" && (
        <Input
          label="Storefront name"
          required
          placeholder="e.g. Atelier Supply Co."
          value={storeName}
          onChange={(e) => setStoreName(e.target.value)}
          hint="Your Seller storefront will be saved in your Cartivo profile."
        />
      )}

      <Input
        label="Email address (Gmail supported)"
        type="email"
        required
        autoComplete="email"
        placeholder="you@gmail.com"
        hint="We will send a 6-digit OTP verification code to this email."
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="Password"
          type="password"
          required
          autoComplete="new-password"
          placeholder="Min. 8 chars"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Input
          label="Confirm password"
          type="password"
          required
          autoComplete="new-password"
          placeholder="Repeat password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
        />
      </div>

      {error && (
        <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
          {error}
        </p>
      )}

      <Button
        type="submit"
        variant={role === "seller" ? "accent" : "primary"}
        size="lg"
        className="w-full"
        disabled={loading}
      >
        {loading ? "Sending OTP code..." : "Continue & Send OTP"}
      </Button>

      <p className="text-center text-[11px] text-slate-400">
        By creating an account, you agree to Cartivo&apos;s Terms of Service and Privacy Policy.
      </p>
    </form>
  );
}
