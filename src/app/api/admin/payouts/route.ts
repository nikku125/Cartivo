import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { safeEqualString } from "@/lib/payments/razorpay";

function isAdminAuthorized(request: NextRequest): boolean {
  const secret = process.env.ADMIN_API_SECRET?.trim();
  if (!secret || secret.length < 16) return false;
  const authHeader = request.headers.get("authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return false;
  const token = authHeader.slice(7).trim();
  return safeEqualString(token, secret);
}

/**
 * Manual Payout Management Endpoint (Admin/Server-Only).
 * Requires Authorization: Bearer <ADMIN_API_SECRET> AND SUPABASE_SERVICE_ROLE_KEY.
 * Payouts can NEVER be marked 'completed' without a verified UTR or Razorpay payout ID.
 */
export async function GET(request: NextRequest) {
  if (!isAdminAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { client: adminClient, error: adminErr } = getSupabaseAdminClient();
  if (!adminClient) {
    return NextResponse.json({ error: adminErr }, { status: 503 });
  }

  const statusFilter = request.nextUrl.searchParams.get("status")?.trim();
  let query = adminClient
    .from("seller_payouts")
    .select("*")
    .order("created_at", { ascending: false });

  if (statusFilter) {
    query = query.eq("status", statusFilter);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ payouts: data ?? [] });
}

export async function PATCH(request: NextRequest) {
  if (!isAdminAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { client: adminClient, error: adminErr } = getSupabaseAdminClient();
  if (!adminClient) {
    return NextResponse.json({ error: adminErr }, { status: 503 });
  }

  const body = (await request.json()) as {
    payoutId?: string;
    status?: string;
    utrNumber?: string;
    razorpayPayoutId?: string;
    failureReason?: string;
    verifiedBy?: string;
  };

  if (!body.payoutId?.trim() || !body.status?.trim()) {
    return NextResponse.json(
      { error: "payoutId and status are required." },
      { status: 400 }
    );
  }

  const { data, error } = await adminClient.rpc("update_seller_payout_status", {
    p_payout_id: body.payoutId.trim(),
    p_next_status: body.status.trim(),
    p_utr_number: body.utrNumber?.trim() ?? undefined,
    p_razorpay_payout_id: body.razorpayPayoutId?.trim() ?? undefined,
    p_failure_reason: body.failureReason?.trim() ?? undefined,
    p_verified_by: body.verifiedBy?.trim() ?? "admin",
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ payout: data });
}
