import { NextResponse, type NextRequest } from "next/server";
import { getRazorpayConfig } from "@/lib/payments/razorpay";
import { getRequestSupabase } from "@/lib/supabase/server";

/**
 * Returns ONLY non-secret payment capability flags for Checkout UI.
 * Never exposes RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET, or SUPABASE_SERVICE_ROLE_KEY.
 */
export async function GET(request: NextRequest) {
  const rzp = getRazorpayConfig();
  let commissionRate = 10;

  try {
    const { supabase } = await getRequestSupabase(request);
    const { data } = await supabase
      .from("platform_commissions")
      .select("commission_rate")
      .eq("scope", "global")
      .eq("is_active", true)
      .order("effective_from", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (data && typeof data.commission_rate === "number") {
      commissionRate = data.commission_rate;
    }
  } catch {
    // Public fallback for unauthenticated preflight
  }

  return NextResponse.json({
    codEnabled: true,
    razorpay: {
      configured: rzp.isConfigured && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY),
      keysPresent: rzp.isConfigured,
      webhookConfigured: rzp.isWebhookConfigured,
      serviceKeyPresent: Boolean(
        process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
      ),
      mode: rzp.mode,
      keyId: rzp.isConfigured ? rzp.keyId : null,
      currency: "INR",
      usdToInrRate: rzp.usdToInrRate,
    },
    commissionRate,
  });
}
