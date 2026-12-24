import { NextResponse, type NextRequest } from "next/server";
import { getRequestSupabase } from "@/lib/supabase/server";

interface OrderItemInput {
  productId: string;
  quantity: number;
  selectedVariants?: Record<string, string>;
}

interface PlaceOrderBody {
  items: OrderItemInput[];
  shippingName: string;
  shippingEmail: string;
  shippingPhone: string;
  shippingAddress: Record<string, string>;
  promoCode?: string;
  paymentMethod?: string;
  idempotencyKey?: string;
  clearCart?: boolean;
}

export async function GET(request: NextRequest) {
  try {
    const { supabase, user, error: authError } = await getRequestSupabase(request);

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const { data, error } = await supabase
      .from("orders")
      .select(
        "*, order_items (id, product_id, seller_id, product_name, product_image, selected_variants, quantity, unit_price, line_total, fulfillment_status)"
      )
      .eq("customer_id", user.id)
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ orders: data ?? [] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load orders." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, user, error: authError } = await getRequestSupabase(request);

    if (authError || !user) {
      return NextResponse.json(
        { error: "Please sign in to place an order." },
        { status: 401 }
      );
    }

    const body = (await request.json()) as Partial<PlaceOrderBody>;

    if (!Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json(
        { error: "Your order must contain at least one item." },
        { status: 400 }
      );
    }

    if (!body.shippingName?.trim()) {
      return NextResponse.json(
        { error: "Customer name is required." },
        { status: 400 }
      );
    }

    if (!body.shippingPhone?.trim()) {
      return NextResponse.json(
        { error: "Phone number is required." },
        { status: 400 }
      );
    }

    if (!body.shippingEmail?.trim()) {
      return NextResponse.json(
        { error: "Delivery email is required." },
        { status: 400 }
      );
    }

    const paymentMethod = (body.paymentMethod ?? "cod").trim().toLowerCase();
    if (paymentMethod !== "cod" && paymentMethod !== "upi") {
      return NextResponse.json(
        { error: "Only UPI (Razorpay) and Cash on Delivery (COD) are currently available." },
        { status: 400 }
      );
    }

    // Strip any client-supplied prices/totals — ONLY pass product_id, quantity, selected_variants
    const sanitizedItems = body.items.map((item) => ({
      product_id: String(item.productId),
      quantity: Math.floor(Number(item.quantity)),
      selected_variants:
        item.selectedVariants && typeof item.selectedVariants === "object"
          ? item.selectedVariants
          : {},
    }));

    if (sanitizedItems.some((i) => !i.product_id || i.quantity <= 0)) {
      return NextResponse.json(
        { error: "Invalid product ID or quantity." },
        { status: 400 }
      );
    }

    const { data, error } = await supabase.rpc("place_order", {
      p_items: sanitizedItems,
      p_shipping_name: body.shippingName.trim(),
      p_shipping_email: body.shippingEmail.trim(),
      p_shipping_phone: body.shippingPhone.trim(),
      p_shipping_address: body.shippingAddress ?? {},
      p_promo_code: body.promoCode?.trim() ?? undefined,
      p_clear_cart: body.clearCart !== false,
      p_payment_method: paymentMethod,
      p_idempotency_key: body.idempotencyKey?.trim() ?? undefined,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    const orderPayload = data as { duplicate?: boolean } | null;
    return NextResponse.json(
      { order: data },
      { status: orderPayload?.duplicate ? 200 : 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not place order." },
      { status: 500 }
    );
  }
}
