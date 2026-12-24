import { NextResponse, type NextRequest } from "next/server";
import { getRequestSupabase } from "@/lib/supabase/server";
import { encryptSensitiveValue } from "@/lib/payments/razorpay";

const UPI_REGEX = /^[a-z0-9.\-_]{2,200}@[a-z]{2,64}$/i;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const ACCOUNT_REGEX = /^[0-9]{9,18}$/;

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

const SELECT_COLUMNS =
  "id, method_type, label, upi_id, account_holder_name, bank_name, account_number_last4, ifsc_code, is_default, is_verified, verified_at, is_active, created_at, updated_at";

function sanitizeRow(row: {
  id: string;
  method_type: string;
  label: string | null;
  upi_id: string | null;
  account_holder_name: string | null;
  bank_name: string | null;
  account_number_last4: string | null;
  ifsc_code: string | null;
  is_default: boolean;
  is_verified: boolean;
  verified_at?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}) {
  // Never return encrypted account ciphertext to the browser
  return {
    id: row.id,
    methodType: row.method_type as "upi" | "bank_account",
    label: row.label,
    upiId: row.upi_id,
    accountHolderName: row.account_holder_name,
    bankName: row.bank_name,
    accountNumberLast4: row.account_number_last4,
    ifscCode: row.ifsc_code,
    isDefault: row.is_default,
    isVerified: row.is_verified,
    verifiedAt: row.verified_at ?? null,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function GET(request: NextRequest) {
  const auth = await requireSeller(request);
  if (!auth.user) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { data, error } = await auth.supabase
    .from("seller_payment_methods")
    .select(SELECT_COLUMNS)
    .eq("seller_id", auth.user.id)
    .eq("is_active", true)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    methods: (data ?? []).map(sanitizeRow),
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireSeller(request);
  if (!auth.user) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = (await request.json()) as {
    methodType?: string;
    label?: string;
    upiId?: string;
    accountHolderName?: string;
    bankName?: string;
    accountNumber?: string;
    ifscCode?: string;
    isDefault?: boolean;
  };

  const methodType = body.methodType?.trim().toLowerCase();
  if (methodType !== "upi" && methodType !== "bank_account") {
    return NextResponse.json(
      { error: "methodType must be 'upi' or 'bank_account'." },
      { status: 400 }
    );
  }

  const label = body.label?.trim().slice(0, 60) || null;
  let insertPayload: {
    seller_id: string;
    method_type: "upi" | "bank_account";
    label: string | null;
    upi_id: string | null;
    account_holder_name: string | null;
    bank_name: string | null;
    account_number_last4: string | null;
    account_number_encrypted: string | null;
    ifsc_code: string | null;
    is_default: boolean;
    is_verified: boolean;
  };

  if (methodType === "upi") {
    const upiId = body.upiId?.trim().toLowerCase() ?? "";
    if (!UPI_REGEX.test(upiId)) {
      return NextResponse.json(
        { error: "Enter a valid UPI ID (for example: name@okaxis or shop@ybl)." },
        { status: 400 }
      );
    }

    insertPayload = {
      seller_id: auth.user.id,
      method_type: "upi",
      label: label ?? "UPI Payout",
      upi_id: upiId,
      account_holder_name: null,
      bank_name: null,
      account_number_last4: null,
      account_number_encrypted: null,
      ifsc_code: null,
      is_default: Boolean(body.isDefault),
      is_verified: false,
    };
  } else {
    const accountHolderName = body.accountHolderName?.trim() ?? "";
    const bankName = body.bankName?.trim() ?? "";
    const rawAccountNumber = (body.accountNumber ?? "").replace(/\s+/g, "");
    const ifscCode = (body.ifscCode ?? "").trim().toUpperCase();

    if (accountHolderName.length < 2) {
      return NextResponse.json(
        { error: "Account holder name is required." },
        { status: 400 }
      );
    }
    if (bankName.length < 2) {
      return NextResponse.json(
        { error: "Bank name is required." },
        { status: 400 }
      );
    }
    if (!ACCOUNT_REGEX.test(rawAccountNumber)) {
      return NextResponse.json(
        { error: "Enter a valid bank account number (9 to 18 digits)." },
        { status: 400 }
      );
    }
    if (!IFSC_REGEX.test(ifscCode)) {
      return NextResponse.json(
        { error: "Enter a valid 11-character IFSC code (for example: SBIN0001234)." },
        { status: 400 }
      );
    }

    insertPayload = {
      seller_id: auth.user.id,
      method_type: "bank_account",
      label: label ?? bankName,
      upi_id: null,
      account_holder_name: accountHolderName,
      bank_name: bankName,
      account_number_last4: rawAccountNumber.slice(-4),
      account_number_encrypted: encryptSensitiveValue(rawAccountNumber),
      ifsc_code: ifscCode,
      is_default: Boolean(body.isDefault),
      is_verified: false,
    };
  }

  // Check if seller has no existing methods -> make first one default automatically
  const { count } = await auth.supabase
    .from("seller_payment_methods")
    .select("id", { count: "exact", head: true })
    .eq("seller_id", auth.user.id)
    .eq("is_active", true);

  const shouldSetDefault = Boolean(body.isDefault) || (count ?? 0) === 0;
  if (shouldSetDefault) {
    await auth.supabase
      .from("seller_payment_methods")
      .update({ is_default: false })
      .eq("seller_id", auth.user.id)
      .eq("is_default", true);
  }

  insertPayload.is_default = shouldSetDefault;

  const { data, error } = await auth.supabase
    .from("seller_payment_methods")
    .insert(insertPayload)
    .select(SELECT_COLUMNS)
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json(
    {
      method: sanitizeRow(data),
      encryptionConfigured: Boolean(
        process.env.PAYOUT_ENCRYPTION_KEY &&
          /^[a-f0-9]{64}$/i.test(process.env.PAYOUT_ENCRYPTION_KEY.trim())
      ),
    },
    { status: 201 }
  );
}

export async function PATCH(request: NextRequest) {
  const auth = await requireSeller(request);
  if (!auth.user) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = (await request.json()) as {
    id?: string;
    label?: string;
    isDefault?: boolean;
    upiId?: string;
    accountHolderName?: string;
    bankName?: string;
    accountNumber?: string;
    ifscCode?: string;
  };

  if (!body.id?.trim()) {
    return NextResponse.json({ error: "Payment method ID is required." }, { status: 400 });
  }

  const { data: existing, error: existingErr } = await auth.supabase
    .from("seller_payment_methods")
    .select(SELECT_COLUMNS)
    .eq("id", body.id.trim())
    .eq("seller_id", auth.user.id)
    .eq("is_active", true)
    .maybeSingle();

  if (existingErr || !existing) {
    return NextResponse.json({ error: "Payout method not found." }, { status: 404 });
  }

  const updateFields: {
    label?: string | null;
    is_default?: boolean;
    upi_id?: string;
    account_holder_name?: string;
    bank_name?: string;
    ifsc_code?: string;
    account_number_last4?: string;
    account_number_encrypted?: string | null;
  } = {};
  let destinationChanged = false;

  if (typeof body.label === "string") {
    updateFields.label = body.label.trim().slice(0, 60) || null;
  }
  if (typeof body.isDefault === "boolean") {
    updateFields.is_default = body.isDefault;
  }

  if (existing.method_type === "upi" && typeof body.upiId === "string") {
    const upiId = body.upiId.trim().toLowerCase();
    if (!UPI_REGEX.test(upiId)) {
      return NextResponse.json(
        { error: "Enter a valid UPI ID (for example: name@okaxis or shop@ybl)." },
        { status: 400 }
      );
    }
    if (upiId !== existing.upi_id) {
      updateFields.upi_id = upiId;
      destinationChanged = true;
    }
  } else if (existing.method_type === "bank_account") {
    if (typeof body.accountHolderName === "string") {
      const holder = body.accountHolderName.trim();
      if (holder.length < 2) {
        return NextResponse.json({ error: "Account holder name is required." }, { status: 400 });
      }
      if (holder !== existing.account_holder_name) {
        updateFields.account_holder_name = holder;
        destinationChanged = true;
      }
    }
    if (typeof body.bankName === "string") {
      const bank = body.bankName.trim();
      if (bank.length < 2) {
        return NextResponse.json({ error: "Bank name is required." }, { status: 400 });
      }
      if (bank !== existing.bank_name) {
        updateFields.bank_name = bank;
        destinationChanged = true;
      }
    }
    if (typeof body.ifscCode === "string") {
      const ifsc = body.ifscCode.trim().toUpperCase();
      if (!IFSC_REGEX.test(ifsc)) {
        return NextResponse.json(
          { error: "Enter a valid 11-character IFSC code (for example: SBIN0001234)." },
          { status: 400 }
        );
      }
      if (ifsc !== existing.ifsc_code) {
        updateFields.ifsc_code = ifsc;
        destinationChanged = true;
      }
    }
    if (typeof body.accountNumber === "string" && body.accountNumber.trim()) {
      const rawAccountNumber = body.accountNumber.replace(/\s+/g, "");
      if (!ACCOUNT_REGEX.test(rawAccountNumber)) {
        return NextResponse.json(
          { error: "Enter a valid bank account number (9 to 18 digits)." },
          { status: 400 }
        );
      }
      updateFields.account_number_last4 = rawAccountNumber.slice(-4);
      updateFields.account_number_encrypted = encryptSensitiveValue(rawAccountNumber);
      destinationChanged = true;
    }
  }

  if (Object.keys(updateFields).length === 0) {
    return NextResponse.json({ method: sanitizeRow(existing), reverificationRequired: false });
  }

  if (body.isDefault) {
    await auth.supabase
      .from("seller_payment_methods")
      .update({ is_default: false })
      .eq("seller_id", auth.user.id)
      .eq("is_default", true);
  }

  // Note: DB trigger private.enforce_payout_method_verification() automatically
  // resets is_verified, verified_at, verified_by & razorpay_fund_account_id
  // whenever any UPI or bank destination column changes.
  const { data, error } = await auth.supabase
    .from("seller_payment_methods")
    .update(updateFields)
    .eq("id", existing.id)
    .eq("seller_id", auth.user.id)
    .select(SELECT_COLUMNS)
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({
    method: sanitizeRow(data),
    reverificationRequired: destinationChanged && !data.is_verified,
  });
}

export async function DELETE(request: NextRequest) {
  const auth = await requireSeller(request);
  if (!auth.user) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const id = request.nextUrl.searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json({ error: "Payment method ID is required." }, { status: 400 });
  }

  // Soft-deactivate so historical payouts keep clean metadata
  const { error } = await auth.supabase
    .from("seller_payment_methods")
    .update({ is_active: false, is_default: false })
    .eq("id", id)
    .eq("seller_id", auth.user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ deleted: true });
}
