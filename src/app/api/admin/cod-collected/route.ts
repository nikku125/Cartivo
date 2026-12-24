import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { safeEqualString } from "@/lib/payments/razorpay";

function isAdminAuthorized(request: NextRequest): boolean {
  const secret = process.env.ADMIN_API_SECRET?.trim();
  if (!secret || secret.length < 16) return false;
  const authHeader = request.headers.get("authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return false;
  return safeEqualString(authHeader.slice(7).trim(), secret);
}

/**
 * Mark a Cash on Delivery (COD) order as cash collected (Admin/Courier webhook only).
 * Moves order_items.earnings_status from 'pending_payment' -> 'eligible' for payout.
 */
export async function POST(request: NextRequest) {
  if (!isAdminAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { client: adminClient, error: adminErr } = getSupabaseAdminClient();
  if (!adminClient) {
    return NextResponse.json({ error: adminErr }, { status: 503 });
  }

  const body = (await request.json()) as {
    orderId?: string;
    verifiedBy?: string;
  };

  if (!body.orderId?.trim()) {
    return NextResponse.json(
      { error: "orderId is required." },
      { status: 400 }
    );
  }

  const { data, error } = await adminClient.rpc("mark_cod_order_collected", {
    p_order_id: body.orderId.trim(),
    p_verified_by: body.verifiedBy?.trim() ?? "admin",
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ result: data });
}
