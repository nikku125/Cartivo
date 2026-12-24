"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { tabFetch } from "@/lib/supabase/client";

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, handler: (resp: Record<string, unknown>) => void) => void;
    };
  }
}

export function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") {
      resolve(false);
      return;
    }
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(true));
      existing.addEventListener("error", () => resolve(false));
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

interface RazorpayCreateOrderData {
  keyId: string;
  mode: "test" | "live";
  orderId: string;
  orderNumber: string;
  razorpayOrderId: string;
  amountMinor: number;
  currency: string;
  prefill: {
    name: string;
    email: string;
    contact: string;
  };
}

export async function launchRazorpayUpiCheckout(params: {
  orderId: string;
  onSuccess: () => void;
  onError: (msg: string) => void;
  onDismiss?: () => void;
}): Promise<void> {
  const createRes = await tabFetch("/api/payments/razorpay/create-order", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orderId: params.orderId }),
  });

  const createData = (await createRes.json()) as RazorpayCreateOrderData & {
    error?: string;
    configured?: boolean;
  };

  if (!createRes.ok || !createData.razorpayOrderId) {
    params.onError(
      createData.error || "Could not initialize Razorpay UPI payment."
    );
    return;
  }

  const loaded = await loadRazorpayScript();
  if (!loaded || !window.Razorpay) {
    params.onError(
      "Could not load Razorpay Checkout script. Please check your internet connection."
    );
    return;
  }

  const rzp = new window.Razorpay({
    key: createData.keyId,
    amount: createData.amountMinor,
    currency: createData.currency,
    name: "Cartivo Marketplace",
    description: `Order ${createData.orderNumber}`,
    order_id: createData.razorpayOrderId,
    prefill: createData.prefill,
    notes: {
      cartivo_order_number: createData.orderNumber,
    },
    config: {
      display: {
        blocks: {
          upi: {
            name: "Pay via UPI",
            instruments: [{ method: "upi" }],
          },
        },
        sequence: ["block.upi"],
        preferences: {
          show_default_blocks: false,
        },
      },
    },
    theme: {
      color: "#1d4ed8",
    },
    modal: {
      ondismiss: () => {
        params.onDismiss?.();
      },
    },
    handler: async (response: {
      razorpay_order_id?: string;
      razorpay_payment_id?: string;
      razorpay_signature?: string;
    }) => {
      try {
        const verifyRes = await tabFetch("/api/payments/razorpay/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            razorpayOrderId: response.razorpay_order_id,
            razorpayPaymentId: response.razorpay_payment_id,
            razorpaySignature: response.razorpay_signature,
          }),
        });
        const verifyData = (await verifyRes.json()) as {
          verified?: boolean;
          error?: string;
        };

        if (!verifyRes.ok || !verifyData.verified) {
          params.onError(
            verifyData.error ||
              "Payment verification failed. Your order stays pending until verified."
          );
          return;
        }

        params.onSuccess();
      } catch {
        params.onError(
          "Could not verify payment with server. Do not pay again until order status refreshes."
        );
      }
    },
  });

  rzp.on("payment.failed", (resp) => {
    const errObj = resp.error as { description?: string } | undefined;
    params.onError(errObj?.description || "UPI payment failed. You can retry.");
  });

  rzp.open();
}

export function RetryPaymentButton({ orderId }: { orderId: string }) {
  const router = useRouter();
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);

  const handleRetry = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await launchRazorpayUpiCheckout({
        orderId,
        onSuccess: () => {
          showToast("UPI payment verified successfully!");
          router.refresh();
          setBusy(false);
        },
        onError: (msg) => {
          showToast(msg, "info");
          router.refresh();
          setBusy(false);
        },
        onDismiss: () => {
          showToast("Payment cancelled. Order remains pending.", "info");
          setBusy(false);
        },
      });
    } catch {
      showToast("Could not launch Razorpay UPI checkout.", "info");
      setBusy(false);
    }
  };

  return (
    <Button
      size="lg"
      disabled={busy}
      onClick={handleRetry}
      className="bg-blue-700 hover:bg-blue-800"
    >
      {busy ? (
        <>
          <Loader2 className="h-4 w-4 animate-spin" />
          Opening Razorpay...
        </>
      ) : (
        <>
          <Smartphone className="h-4 w-4" />
          Pay with UPI (Razorpay)
        </>
      )}
    </Button>
  );
}
