import { NextResponse, type NextRequest } from "next/server";
import { getRequestSupabase } from "@/lib/supabase/server";

async function requireSeller(request: NextRequest) {
  const { supabase, user, error: authError } = await getRequestSupabase(request);

  if (authError || !user) {
    return { supabase, user: null, error: "Authentication required.", status: 401 };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role !== "seller") {
    return { supabase, user: null, error: "Seller access required.", status: 403 };
  }

  return { supabase, user, error: null, status: 200 };
}

export async function GET(request: NextRequest) {
  const auth = await requireSeller(request);
  if (!auth.user) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const [summaryRes, payoutsRes, methodsRes, earningsRes] = await Promise.all([
    auth.supabase.rpc("get_seller_payout_summary"),
    auth.supabase
      .from("seller_payouts")
      .select(
        "id, payout_number, payout_mode, status, currency, amount, destination_snapshot, utr_number, razorpay_payout_id, notes, failure_reason, requested_at, processed_at, completed_at, created_at"
      )
      .eq("seller_id", auth.user.id)
      .order("created_at", { ascending: false }),
    auth.supabase
      .from("seller_payment_methods")
      .select(
        "id, method_type, label, upi_id, account_holder_name, bank_name, account_number_last4, ifsc_code, is_default, is_verified, is_active, created_at"
      )
      .eq("seller_id", auth.user.id)
      .eq("is_active", true)
      .order("is_default", { ascending: false })
      .order("created_at", { ascending: false }),
    auth.supabase
      .from("order_items")
      .select(
        "id, order_id, product_name, quantity, line_total, commission_rate, commission_amount, seller_earnings, earnings_status, fulfillment_status, created_at, orders (order_number, payment_method, payment_status)"
      )
      .eq("seller_id", auth.user.id)
      .order("created_at", { ascending: false })
      .limit(25),
  ]);

  if (summaryRes.error) {
    return NextResponse.json({ error: summaryRes.error.message }, { status: 500 });
  }

  return NextResponse.json({
    summary: summaryRes.data,
    payouts: payoutsRes.data ?? [],
    paymentMethods: methodsRes.data ?? [],
    earningsLedger: earningsRes.data ?? [],
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireSeller(request);
  if (!auth.user) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = (await request.json()) as {
    paymentMethodId?: string;
    amount?: number;
    idempotencyKey?: string;
    notes?: string;
  };

  const paymentMethodId = body.paymentMethodId?.trim();
  const amount = Number(body.amount);

  if (!paymentMethodId) {
    return NextResponse.json(
      { error: "Please select a payout destination (UPI ID or Bank Account)." },
      { status: 400 }
    );
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json(
      { error: "Enter a valid payout amount greater than 0." },
      { status: 400 }
    );
  }

  const { data, error } = await auth.supabase.rpc("request_seller_payout", {
    p_payment_method_id: paymentMethodId,
    p_amount: Math.round(amount * 100) / 100,
    p_idempotency_key: body.idempotencyKey?.trim() ?? undefined,
    p_notes: body.notes?.trim() ?? undefined,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json(
    { payout: data },
    { status: (data as { duplicate?: boolean } | null)?.duplicate ? 200 : 201 }
  );
}
