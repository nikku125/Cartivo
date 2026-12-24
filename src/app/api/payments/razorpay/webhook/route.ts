import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  getRazorpayConfig,
  maskUpiVpa,
  verifyRazorpayWebhookSignature,
} from "@/lib/payments/razorpay";

interface RazorpayWebhookPayload {
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
        method?: string;
        vpa?: string | null;
        error_description?: string | null;
      };
    };
  };
}

export async function POST(request: NextRequest) {
  try {
    const rzp = getRazorpayConfig();
    if (!rzp.isWebhookConfigured) {
      return NextResponse.json(
        { error: "RAZORPAY_WEBHOOK_SECRET is not configured." },
        { status: 503 }
      );
    }

    // Must read raw text body for exact HMAC verification
    const rawBody = await request.text();
    const signature = request.headers.get("x-razorpay-signature") ?? "";
    const eventId = request.headers.get("x-razorpay-event-id") ?? undefined;

    const valid = verifyRazorpayWebhookSignature({ rawBody, signature });
    if (!valid) {
      return NextResponse.json(
        { error: "Invalid webhook signature." },
        { status: 401 }
      );
    }

    const { client: adminClient, error: adminErr } = getSupabaseAdminClient();
    if (!adminClient) {
      return NextResponse.json(
        { error: adminErr ?? "Server misconfigured." },
        { status: 503 }
      );
    }

    const payload = JSON.parse(rawBody) as RazorpayWebhookPayload;
    const event = payload.event ?? "";
    const entity = payload.payload?.payment?.entity;

    if (!entity?.order_id) {
      return NextResponse.json({ received: true, ignored: true });
    }

    if (event === "payment.captured" || event === "order.paid") {
      if (!entity.id) {
        return NextResponse.json({ received: true, ignored: true });
      }

      const { error } = await adminClient.rpc("mark_order_payment_verified", {
        p_razorpay_order_id: entity.order_id,
        p_razorpay_payment_id: entity.id,
        p_paid_amount_minor: entity.amount ?? 0,
        p_currency: entity.currency ?? "INR",
        p_upi_vpa_masked: maskUpiVpa(entity.vpa) ?? undefined,
        p_event_id: eventId,
        p_metadata: {
          razorpay_method: entity.method ?? "upi",
          razorpay_status: entity.status ?? "captured",
          verified_via: `webhook:${event}`,
        },
      });

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }

      return NextResponse.json({ received: true, processed: event });
    }

    if (event === "payment.failed") {
      await adminClient.rpc("mark_order_payment_failed", {
        p_razorpay_order_id: entity.order_id,
        p_reason: entity.error_description ?? "Payment failed at gateway",
        p_event_id: eventId,
      });

      return NextResponse.json({ received: true, processed: event });
    }

    return NextResponse.json({ received: true, ignored: true, event });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Webhook error." },
      { status: 500 }
    );
  }
}
