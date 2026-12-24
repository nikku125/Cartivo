import { NextResponse, type NextRequest } from "next/server";
import { getRequestSupabase } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  try {
    const { supabase, user, error: authError } = await getRequestSupabase(request);

    if (authError || !user) {
      return NextResponse.json(
        { error: "Please sign in to cancel an order." },
        { status: 401 }
      );
    }

    const body = (await request.json()) as {
      orderId?: string;
      reason?: string;
    };

    if (!body.orderId?.trim()) {
      return NextResponse.json(
        { error: "Order ID is required." },
        { status: 400 }
      );
    }

    const { data, error } = await supabase.rpc("cancel_order", {
      p_order_id: body.orderId.trim(),
      p_reason: body.reason?.trim() ?? undefined,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ order: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not cancel order." },
      { status: 500 }
    );
  }
}
