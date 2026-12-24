import { NextResponse, type NextRequest } from "next/server";
import { getRequestSupabase } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  fetchRazorpayPayment,
  getRazorpayConfig,
  maskUpiVpa,
  verifyRazorpayPaymentSignature,
} from "@/lib/payments/razorpay";

interface VerifyBody {
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
}

export async function POST(request: NextRequest) {
  try {
    const { user, error: authError } = await getRequestSupabase(request);

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const rzp = getRazorpayConfig();
    if (!rzp.isConfigured) {
      return NextResponse.json(
        { error: "Razorpay credentials are not configured.", configured: false },
        { status: 503 }
      );
    }

    const { client: adminClient, error: adminErr } = getSupabaseAdminClient();
    if (!adminClient) {
      return NextResponse.json(
        { error: adminErr ?? "Server configuration error.", configured: false },
        { status: 503 }
      );
    }

    const body = (await request.json()) as VerifyBody;
    const razorpayOrderId = body.razorpayOrderId?.trim();
    const razorpayPaymentId = body.razorpayPaymentId?.trim();
    const razorpaySignature = body.razorpaySignature?.trim();

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return NextResponse.json(
        { error: "Missing Razorpay payment verification parameters." },
        { status: 400 }
      );
    }

    // 1. Verify customer actually owns the payment record
    const { data: paymentRow } = await adminClient
      .from("payments")
      .select("id, order_id, customer_id, amount_minor, currency, status")
      .eq("razorpay_order_id", razorpayOrderId)
      .maybeSingle();

    if (!paymentRow || paymentRow.customer_id !== user.id) {
      return NextResponse.json(
        { error: "Payment record not found for your account." },
        { status: 404 }
      );
    }

    // 2. Cryptographically verify Razorpay Checkout HMAC-SHA256 signature
    const signatureValid = verifyRazorpayPaymentSignature({
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
    });

    if (!signatureValid) {
      await adminClient.rpc("mark_order_payment_failed", {
        p_razorpay_order_id: razorpayOrderId,
        p_reason: "Invalid Razorpay payment signature",
      });
      return NextResponse.json(
        { error: "Payment signature verification failed." },
        { status: 400 }
      );
    }

    // 3. Independently confirm payment status, order_id, amount & currency with Razorpay API
    const rzpPayment = await fetchRazorpayPayment(razorpayPaymentId);

    if (rzpPayment.order_id !== razorpayOrderId) {
      return NextResponse.json(
        { error: "Razorpay order ID mismatch." },
        { status: 400 }
      );
    }

    if (
      rzpPayment.status !== "captured" &&
      rzpPayment.status !== "authorized"
    ) {
      await adminClient.rpc("mark_order_payment_failed", {
        p_razorpay_order_id: razorpayOrderId,
        p_reason:
          rzpPayment.error_description ??
          `Unexpected Razorpay status: ${rzpPayment.status}`,
      });
      return NextResponse.json(
        { error: "Payment has not been completed yet." },
        { status: 400 }
      );
    }

    // 4. Atomically verify amount/currency and mark order paid inside Postgres (idempotent!)
    const { data: verified, error: verifyError } = await adminClient.rpc(
      "mark_order_payment_verified",
      {
        p_razorpay_order_id: razorpayOrderId,
        p_razorpay_payment_id: razorpayPaymentId,
        p_paid_amount_minor: rzpPayment.amount,
        p_currency: rzpPayment.currency,
        p_upi_vpa_masked: maskUpiVpa(rzpPayment.vpa) ?? undefined,
        p_metadata: {
          razorpay_method: rzpPayment.method,
          razorpay_status: rzpPayment.status,
          verified_via: "checkout_callback",
        },
      }
    );

    if (verifyError) {
      return NextResponse.json({ error: verifyError.message }, { status: 400 });
    }

    return NextResponse.json({ verified: true, result: verified });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Payment verification failed.",
      },
      { status: 500 }
    );
  }
}
