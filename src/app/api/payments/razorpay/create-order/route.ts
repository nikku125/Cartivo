import { NextResponse, type NextRequest } from "next/server";
import { getRequestSupabase } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  createRazorpayOrder,
  getRazorpayConfig,
  toRazorpayInrAmount,
} from "@/lib/payments/razorpay";

export async function POST(request: NextRequest) {
  try {
    const { supabase, user, error: authError } = await getRequestSupabase(request);

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const rzp = getRazorpayConfig();
    if (!rzp.isConfigured || !rzp.keyId) {
      return NextResponse.json(
        {
          error:
            "Razorpay test credentials are not configured yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to .env.local to enable UPI payments.",
          configured: false,
        },
        { status: 503 }
      );
    }

    const { client: adminClient, error: adminErr } = getSupabaseAdminClient();
    if (!adminClient) {
      return NextResponse.json(
        {
          error:
            adminErr ??
            "Server payment verification is missing SUPABASE_SERVICE_ROLE_KEY.",
          configured: false,
        },
        { status: 503 }
      );
    }

    const body = (await request.json()) as { orderId?: string };
    const orderId = body.orderId?.trim();
    if (!orderId) {
      return NextResponse.json(
        { error: "Order ID is required." },
        { status: 400 }
      );
    }

    // Fetch authoritative order strictly owned by this customer (never trust client amount!)
    const { data: order, error: orderError } = await supabase
      .from("orders")
      .select(
        "id, order_number, customer_id, status, payment_method, payment_status, currency, total_amount, shipping_name, shipping_email, shipping_phone"
      )
      .eq("id", orderId)
      .eq("customer_id", user.id)
      .maybeSingle();

    if (orderError || !order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    if (order.payment_method !== "upi") {
      return NextResponse.json(
        { error: "This order is not configured for UPI payment." },
        { status: 400 }
      );
    }

    if (order.payment_status === "paid" || order.payment_status === "cod_collected") {
      return NextResponse.json(
        { error: "This order is already paid." },
        { status: 409 }
      );
    }

    if (order.status === "cancelled" || order.status === "refunded") {
      return NextResponse.json(
        { error: "Cannot pay for a cancelled or refunded order." },
        { status: 400 }
      );
    }

    // Reuse existing Razorpay order ID if one is already pending for this order (prevents duplicate orders!)
    const { data: existingPayment } = await adminClient
      .from("payments")
      .select("razorpay_order_id, amount_minor, currency, exchange_rate, status")
      .eq("order_id", order.id)
      .eq("provider", "razorpay")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (
      existingPayment?.razorpay_order_id &&
      (existingPayment.status === "pending" || existingPayment.status === "created")
    ) {
      return NextResponse.json({
        keyId: rzp.keyId,
        mode: rzp.mode,
        orderId: order.id,
        orderNumber: order.order_number,
        razorpayOrderId: existingPayment.razorpay_order_id,
        amountMinor: existingPayment.amount_minor,
        currency: existingPayment.currency,
        exchangeRate: Number(existingPayment.exchange_rate),
        prefill: {
          name: order.shipping_name,
          email: order.shipping_email,
          contact: order.shipping_phone ?? "",
        },
      });
    }

    const conversion = toRazorpayInrAmount(
      Number(order.total_amount),
      order.currency
    );

    const rzpOrder = await createRazorpayOrder({
      amountMinor: conversion.amountMinor,
      currency: conversion.currency,
      receipt: order.order_number,
      notes: {
        cartivo_order_id: order.id,
        cartivo_order_number: order.order_number,
        customer_id: user.id,
        original_currency: order.currency,
        original_total: String(order.total_amount),
      },
    });

    const { error: attachError } = await adminClient.rpc("attach_razorpay_order", {
      p_order_id: order.id,
      p_razorpay_order_id: rzpOrder.id,
      p_amount_minor: conversion.amountMinor,
      p_currency: conversion.currency,
      p_exchange_rate: conversion.exchangeRate,
    });

    if (attachError) {
      return NextResponse.json({ error: attachError.message }, { status: 500 });
    }

    return NextResponse.json({
      keyId: rzp.keyId,
      mode: rzp.mode,
      orderId: order.id,
      orderNumber: order.order_number,
      razorpayOrderId: rzpOrder.id,
      amountMinor: conversion.amountMinor,
      currency: conversion.currency,
      exchangeRate: conversion.exchangeRate,
      prefill: {
        name: order.shipping_name,
        email: order.shipping_email,
        contact: order.shipping_phone ?? "",
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to initialize Razorpay UPI order.",
      },
      { status: 500 }
    );
  }
}
