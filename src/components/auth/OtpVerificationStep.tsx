"use client";

import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { ArrowLeft, CheckCircle2, Mail, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

const OTP_LENGTH = 6;
const RESEND_COOLDOWN_SECONDS = 60;

interface OtpVerificationStepProps {
  email: string;
  onBack: () => void;
  onVerified: () => Promise<void> | void;
  backLabel?: string;
}

export function OtpVerificationStep({
  email,
  onBack,
  onVerified,
  backLabel = "Change email",
}: OtpVerificationStepProps) {
  const { showToast } = useToast();
  const [digits, setDigits] = useState<string[]>(Array(OTP_LENGTH).fill(""));
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SECONDS);
  const [error, setError] = useState("");
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    inputRefs.current[0]?.focus();
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const token = digits.join("");

  const handleDigitChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, "");
    setError("");

    if (!cleaned) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = "";
        return next;
      });
      return;
    }

    // Handle multi-digit input (e.g. mobile SMS/email autofill)
    if (cleaned.length > 1) {
      const nextDigits = [...digits];
      for (let i = 0; i < cleaned.length && index + i < OTP_LENGTH; i++) {
        nextDigits[index + i] = cleaned[i];
      }
      setDigits(nextDigits);
      const focusIdx = Math.min(index + cleaned.length, OTP_LENGTH - 1);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    setDigits((prev) => {
      const next = [...prev];
      next[index] = cleaned;
      return next;
    });

    if (index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowLeft" && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "");
    if (!pasted) return;
    e.preventDefault();
    setError("");
    const next = Array(OTP_LENGTH).fill("");
    for (let i = 0; i < Math.min(pasted.length, OTP_LENGTH); i++) {
      next[i] = pasted[i];
    }
    setDigits(next);
    const focusIdx = Math.min(pasted.length, OTP_LENGTH - 1);
    inputRefs.current[focusIdx]?.focus();
  };

  const handleVerify = async (e: FormEvent) => {
    e.preventDefault();
    if (token.length !== OTP_LENGTH) {
      setError(`Please enter all ${OTP_LENGTH} digits from your verification email.`);
      return;
    }

    setError("");
    setVerifying(true);
    try {
      const supabase = createClient();
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        email,
        token,
        type: "signup",
      });

      if (verifyError) {
        setError(verifyError.message || "Invalid or expired OTP code. Please try again.");
        setVerifying(false);
        return;
      }

      if (!data.session && !data.user) {
        setError("Verification could not be completed. Please request a new code.");
        setVerifying(false);
        return;
      }

      showToast("Email verified successfully! Welcome to Cartivo.");
      await onVerified();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setVerifying(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || resending) return;
    setError("");
    setResending(true);
    try {
      const supabase = createClient();
      const { error: resendError } = await supabase.auth.resend({
        type: "signup",
        email,
      });

      if (resendError) {
        setError(resendError.message);
      } else {
        setCooldown(RESEND_COOLDOWN_SECONDS);
        setDigits(Array(OTP_LENGTH).fill(""));
        inputRefs.current[0]?.focus();
        showToast("A new 6-digit OTP code has been sent to your email.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resend OTP code.");
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header badge */}
      <div className="rounded-2xl border border-blue-100 bg-blue-50/70 p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white">
            <Mail className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-950">
              Verify your email address
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
              We sent a {OTP_LENGTH}-digit OTP code to{" "}
              <span className="font-semibold text-slate-900 break-all">{email}</span>.
              Enter it below to activate your Cartivo account.
            </p>
          </div>
        </div>
      </div>

      {/* 6-digit OTP Form */}
      <form onSubmit={handleVerify} className="space-y-5">
        <div className="space-y-2.5">
          <label
            htmlFor="otp-digit-0"
            className="block text-sm font-medium text-slate-800"
          >
            Enter {OTP_LENGTH}-digit verification code
          </label>
          <div className="grid grid-cols-6 gap-2 sm:gap-3">
            {digits.map((digit, index) => (
              <input
                key={index}
                id={`otp-digit-${index}`}
                ref={(el) => {
                  inputRefs.current[index] = el;
                }}
                type="text"
                inputMode="numeric"
                autoComplete={index === 0 ? "one-time-code" : "off"}
                maxLength={OTP_LENGTH}
                value={digit}
                onChange={(e) => handleDigitChange(index, e.target.value)}
                onKeyDown={(e) => handleKeyDown(index, e)}
                onPaste={handlePaste}
                aria-label={`OTP digit ${index + 1}`}
                className={cn(
                  "h-13 w-full rounded-xl border bg-white text-center text-xl font-bold text-slate-950 transition-all focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/20 sm:h-14 sm:text-2xl",
                  error ? "border-rose-300" : digit ? "border-slate-900" : "border-slate-200"
                )}
              />
            ))}
          </div>
          <p className="text-[11px] text-slate-500">
            Tip: You can paste the full code directly. Check Spam or Promotions if you don&apos;t see it.
          </p>
        </div>

        {error && (
          <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
            {error}
          </p>
        )}

        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={verifying || token.length !== OTP_LENGTH}
        >
          <CheckCircle2 className="h-4.5 w-4.5" />
          {verifying ? "Verifying OTP..." : "Verify & Activate Account"}
        </Button>
      </form>

      {/* Footer actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 font-semibold text-slate-600 transition-colors hover:text-slate-950"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {backLabel}
        </button>

        <button
          type="button"
          disabled={cooldown > 0 || resending}
          onClick={handleResend}
          className={cn(
            "inline-flex items-center gap-1.5 font-semibold transition-colors",
            cooldown > 0 || resending
              ? "cursor-not-allowed text-slate-400"
              : "text-blue-700 hover:underline"
          )}
        >
          <RefreshCw className={cn("h-3.5 w-3.5", resending && "animate-spin")} />
          {resending
            ? "Sending..."
            : cooldown > 0
            ? `Resend OTP in ${cooldown}s`
            : "Resend OTP"}
        </button>
      </div>
    </div>
  );
}
