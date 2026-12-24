import crypto from "crypto";

export interface RazorpayConfig {
  keyId: string | null;
  keySecret: string | null;
  webhookSecret: string | null;
  isConfigured: boolean;
  isWebhookConfigured: boolean;
  mode: "test" | "live" | "unconfigured";
  usdToInrRate: number;
}

export function getRazorpayConfig(): RazorpayConfig {
  const keyId =
    process.env.RAZORPAY_KEY_ID?.trim() ||
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID?.trim() ||
    null;
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || null;
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || null;

  const rawRate = Number(process.env.RAZORPAY_USD_TO_INR_RATE ?? "84");
  const usdToInrRate = Number.isFinite(rawRate) && rawRate > 0 ? rawRate : 84;

  const isConfigured = Boolean(keyId && keySecret);
  const mode: RazorpayConfig["mode"] = !keyId
    ? "unconfigured"
    : keyId.startsWith("rzp_live_")
    ? "live"
    : "test";

  return {
    keyId,
    keySecret,
    webhookSecret,
    isConfigured,
    isWebhookConfigured: Boolean(webhookSecret),
    mode,
    usdToInrRate,
  };
}

/**
 * Convert an order total to Razorpay INR paise (minor unit).
 * UPI via Razorpay strictly requires INR.
 */
export function toRazorpayInrAmount(
  orderTotal: number,
  orderCurrency: string
): {
  currency: "INR";
  exchangeRate: number;
  amountInr: number;
  amountMinor: number;
} {
  const cfg = getRazorpayConfig();
  const isAlreadyInr = orderCurrency.toUpperCase() === "INR";
  const exchangeRate = isAlreadyInr ? 1 : cfg.usdToInrRate;
  const amountInr = Math.round(orderTotal * exchangeRate * 100) / 100;
  const amountMinor = Math.max(100, Math.round(amountInr * 100)); // Razorpay min ₹1 (100 paise)

  return {
    currency: "INR",
    exchangeRate,
    amountInr,
    amountMinor,
  };
}

export function maskUpiVpa(vpa?: string | null): string | null {
  if (!vpa || !vpa.includes("@")) return null;
  const [local, domain] = vpa.split("@");
  if (!local || !domain) return null;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

/**
 * Constant-time HMAC-SHA256 verification for Razorpay Checkout callbacks.
 */
export function verifyRazorpayPaymentSignature(params: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): boolean {
  const { keySecret } = getRazorpayConfig();
  if (!keySecret) return false;

  const expected = crypto
    .createHmac("sha256", keySecret)
    .update(`${params.razorpayOrderId}|${params.razorpayPaymentId}`)
    .digest("hex");

  return safeEqualHex(expected, params.razorpaySignature);
}

/**
 * Constant-time HMAC-SHA256 verification for Razorpay webhook raw body.
 */
export function verifyRazorpayWebhookSignature(params: {
  rawBody: string;
  signature: string;
}): boolean {
  const { webhookSecret } = getRazorpayConfig();
  if (!webhookSecret || !params.signature) return false;

  const expected = crypto
    .createHmac("sha256", webhookSecret)
    .update(params.rawBody)
    .digest("hex");

  return safeEqualHex(expected, params.signature);
}

export function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function safeEqualHex(expectedHex: string, receivedHex: string): boolean {
  if (!/^[a-f0-9]+$/i.test(expectedHex) || !/^[a-f0-9]+$/i.test(receivedHex)) {
    return false;
  }
  const bufA = Buffer.from(expectedHex.toLowerCase(), "hex");
  const bufB = Buffer.from(receivedHex.toLowerCase(), "hex");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export interface RazorpayOrderResponse {
  id: string;
  entity: "order";
  amount: number;
  currency: string;
  receipt: string;
  status: string;
}

export interface RazorpayPaymentResponse {
  id: string;
  entity: "payment";
  amount: number;
  currency: string;
  status: "created" | "authorized" | "captured" | "refunded" | "failed";
  order_id: string;
  method: string;
  vpa?: string | null;
  error_description?: string | null;
}

function getRazorpayAuthHeader(): string {
  const { keyId, keySecret } = getRazorpayConfig();
  if (!keyId || !keySecret) {
    throw new Error("Razorpay credentials are not configured.");
  }
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`;
}

export async function createRazorpayOrder(params: {
  amountMinor: number;
  currency: "INR";
  receipt: string;
  notes?: Record<string, string>;
}): Promise<RazorpayOrderResponse> {
  const response = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: getRazorpayAuthHeader(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: params.amountMinor,
      currency: params.currency,
      receipt: params.receipt.slice(0, 40),
      notes: params.notes ?? {},
    }),
    cache: "no-store",
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(
      `Razorpay order creation failed (${response.status}): ${errText.slice(0, 300)}`
    );
  }

  return (await response.json()) as RazorpayOrderResponse;
}

export async function fetchRazorpayPayment(
  paymentId: string
): Promise<RazorpayPaymentResponse> {
  const response = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
    {
      method: "GET",
      headers: {
        Authorization: getRazorpayAuthHeader(),
      },
      cache: "no-store",
    }
  );

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(
      `Razorpay payment lookup failed (${response.status}): ${errText.slice(0, 300)}`
    );
  }

  return (await response.json()) as RazorpayPaymentResponse;
}

/**
 * Optional AES-256-GCM encryption for storing seller bank account numbers at rest.
 * If PAYOUT_ENCRYPTION_KEY (64 hex chars / 32 bytes) is unset, returns null and
 * only account_number_last4 is persisted (never raw plaintext).
 */
export function encryptSensitiveValue(plaintext: string): string | null {
  const keyHex = process.env.PAYOUT_ENCRYPTION_KEY?.trim();
  if (!keyHex || !/^[a-f0-9]{64}$/i.test(keyHex)) {
    return null;
  }

  const key = Buffer.from(keyHex, "hex");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

/**
 * Future-ready adapter interface for Razorpay Route (split transfers to Linked Accounts).
 * Manual payouts remain active until live approval and Linked Accounts are configured.
 */
export interface RouteTransferInput {
  razorpayPaymentId: string;
  sellerLinkedAccountId: string;
  amountMinor: number;
  currency: "INR";
  payoutNumber: string;
}

export function buildRazorpayRouteTransferPayload(input: RouteTransferInput) {
  return {
    transfers: [
      {
        account: input.sellerLinkedAccountId,
        amount: input.amountMinor,
        currency: input.currency,
        notes: {
          cartivo_payout_number: input.payoutNumber,
          source_payment_id: input.razorpayPaymentId,
        },
        on_hold: 0,
      },
    ],
  };
}
