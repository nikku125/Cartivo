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

export async function GET(request: NextRequest) {
  if (!isAdminAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { client: adminClient, error: adminErr } = getSupabaseAdminClient();
  if (!adminClient) {
    return NextResponse.json({ error: adminErr }, { status: 503 });
  }

  const { data, error } = await adminClient
    .from("platform_commissions")
    .select("*")
    .order("is_active", { ascending: false })
    .order("effective_from", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ commissions: data ?? [] });
}

export async function POST(request: NextRequest) {
  if (!isAdminAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { client: adminClient, error: adminErr } = getSupabaseAdminClient();
  if (!adminClient) {
    return NextResponse.json({ error: adminErr }, { status: 503 });
  }

  const body = (await request.json()) as {
    name?: string;
    scope?: "global" | "category" | "seller";
    categoryId?: string;
    sellerId?: string;
    commissionRate?: number;
    notes?: string;
  };

  const scope = body.scope ?? "global";
  const rate = Number(body.commissionRate);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    return NextResponse.json(
      { error: "commissionRate must be between 0 and 100." },
      { status: 400 }
    );
  }

  if (scope === "global") {
    await adminClient
      .from("platform_commissions")
      .update({ is_active: false })
      .eq("scope", "global")
      .eq("is_active", true);
  }

  const { data, error } = await adminClient
    .from("platform_commissions")
    .insert({
      name: body.name?.trim() || `${scope} commission (${rate}%)`,
      scope,
      category_id: scope === "category" ? body.categoryId ?? null : null,
      seller_id: scope === "seller" ? body.sellerId ?? null : null,
      commission_rate: Math.round(rate * 100) / 100,
      is_active: true,
      notes: body.notes?.trim() ?? null,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ commission: data }, { status: 201 });
}
