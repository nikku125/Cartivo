"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, X, XCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { tabFetch } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const CANCEL_REASONS = [
  "Ordered by mistake",
  "Need to change delivery address",
  "Found a better price",
  "Changed my mind",
  "Other reason",
];

interface CancelOrderButtonProps {
  orderId: string;
  orderNumber: string;
  size?: "sm" | "md" | "lg";
  className?: string;
  onCancelled?: (orderId: string) => void;
}

export function CancelOrderButton({
  orderId,
  orderNumber,
  size = "sm",
  className,
  onCancelled,
}: CancelOrderButtonProps) {
  const router = useRouter();
  const { showToast } = useToast();

  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(CANCEL_REASONS[0]);
  const [customNote, setCustomNote] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState("");

  const handleConfirm = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setCancelling(true);
    try {
      const finalReason =
        reason === "Other reason" && customNote.trim()
          ? customNote.trim()
          : customNote.trim()
          ? `${reason} — ${customNote.trim()}`
          : reason;

      const res = await tabFetch("/api/orders/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, reason: finalReason }),
      });

      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Could not cancel this order.");
        setCancelling(false);
        return;
      }

      setOpen(false);
      showToast(`Order ${orderNumber} has been cancelled and stock restored.`, "info");
      if (onCancelled) {
        onCancelled(orderId);
      }
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error cancelling order."
      );
    } finally {
      setCancelling(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size={size}
        onClick={() => {
          setError("");
          setOpen(true);
        }}
        className={cn(
          "border-rose-200 bg-rose-50/70 text-rose-700 hover:border-rose-300 hover:bg-rose-100",
          className
        )}
      >
        <XCircle className="h-4 w-4" />
        Cancel Order
      </Button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
            onClick={() => !cancelling && setOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-950">
                    Cancel Order {orderNumber}?
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Your order will be cancelled immediately and product stock
                    will be restored.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => !cancelling && setOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleConfirm} className="space-y-4">
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-slate-700">
                  Select a reason
                </span>
                <div className="space-y-1.5">
                  {CANCEL_REASONS.map((opt) => (
                    <label
                      key={opt}
                      className={cn(
                        "flex cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium transition-colors",
                        reason === opt
                          ? "border-slate-950 bg-slate-950/5 text-slate-950"
                          : "border-slate-200 text-slate-700 hover:bg-slate-50"
                      )}
                    >
                      <input
                        type="radio"
                        name="cancel-reason"
                        checked={reason === opt}
                        onChange={() => setReason(opt)}
                        className="h-3.5 w-3.5 accent-slate-950"
                      />
                      {opt}
                    </label>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="cancel-note"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Additional note (optional)
                </label>
                <textarea
                  id="cancel-note"
                  rows={2}
                  placeholder="Share any extra details..."
                  value={customNote}
                  onChange={(e) => setCustomNote(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 p-3 text-xs text-slate-950 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>

              {error && (
                <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  {error}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  disabled={cancelling}
                  onClick={() => setOpen(false)}
                >
                  Keep Order
                </Button>
                <Button type="submit" variant="danger" disabled={cancelling}>
                  {cancelling && <Loader2 className="h-4 w-4 animate-spin" />}
                  {cancelling ? "Cancelling..." : "Confirm Cancellation"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
