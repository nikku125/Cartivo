export type CurrencyCode =
  | "INR"
  | "USD"
  | "GBP"
  | "EUR"
  | "AED"
  | "CAD"
  | "AUD"
  | "SGD"
  | "JPY"
  | "PKR"
  | "BDT"
  | "SAR";

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  locale: string;
  label: string;
  flag: string;
  rateFromUsd: number;
  decimals: number;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyMeta> = {
  INR: {
    code: "INR",
    symbol: "₹",
    locale: "en-IN",
    label: "Indian Rupee",
    flag: "🇮🇳",
    rateFromUsd: 84,
    decimals: 0,
  },
  USD: {
    code: "USD",
    symbol: "$",
    locale: "en-US",
    label: "US Dollar",
    flag: "🇺🇸",
    rateFromUsd: 1,
    decimals: 2,
  },
  GBP: {
    code: "GBP",
    symbol: "£",
    locale: "en-GB",
    label: "British Pound",
    flag: "🇬🇧",
    rateFromUsd: 0.79,
    decimals: 2,
  },
  EUR: {
    code: "EUR",
    symbol: "€",
    locale: "de-DE",
    label: "Euro",
    flag: "🇪🇺",
    rateFromUsd: 0.92,
    decimals: 2,
  },
  AED: {
    code: "AED",
    symbol: "AED",
    locale: "en-AE",
    label: "UAE Dirham",
    flag: "🇦🇪",
    rateFromUsd: 3.67,
    decimals: 2,
  },
  CAD: {
    code: "CAD",
    symbol: "CA$",
    locale: "en-CA",
    label: "Canadian Dollar",
    flag: "🇨🇦",
    rateFromUsd: 1.39,
    decimals: 2,
  },
  AUD: {
    code: "AUD",
    symbol: "A$",
    locale: "en-AU",
    label: "Australian Dollar",
    flag: "🇦🇺",
    rateFromUsd: 1.53,
    decimals: 2,
  },
  SGD: {
    code: "SGD",
    symbol: "S$",
    locale: "en-SG",
    label: "Singapore Dollar",
    flag: "🇸🇬",
    rateFromUsd: 1.34,
    decimals: 2,
  },
  JPY: {
    code: "JPY",
    symbol: "¥",
    locale: "ja-JP",
    label: "Japanese Yen",
    flag: "🇯🇵",
    rateFromUsd: 153,
    decimals: 0,
  },
  PKR: {
    code: "PKR",
    symbol: "Rs",
    locale: "en-PK",
    label: "Pakistani Rupee",
    flag: "🇵🇰",
    rateFromUsd: 278,
    decimals: 0,
  },
  BDT: {
    code: "BDT",
    symbol: "৳",
    locale: "en-BD",
    label: "Bangladeshi Taka",
    flag: "🇧🇩",
    rateFromUsd: 120,
    decimals: 0,
  },
  SAR: {
    code: "SAR",
    symbol: "SAR",
    locale: "en-SA",
    label: "Saudi Riyal",
    flag: "🇸🇦",
    rateFromUsd: 3.75,
    decimals: 2,
  },
};

export const CURRENCY_LIST: CurrencyMeta[] = Object.values(CURRENCIES);

export interface CurrencyDetectionSignals {
  phone?: string | null;
  email?: string | null;
  timezone?: string | null;
  locale?: string | null;
}

export function isCurrencyCode(value: string | null | undefined): value is CurrencyCode {
  return Boolean(value && value in CURRENCIES);
}

/**
 * Detects user's local currency from mobile number, email domain, browser timezone,
 * or browser locale. Never guesses INR blindly for clearly non-Indian numbers.
 */
export function detectCurrencyFromSignals(
  signals: CurrencyDetectionSignals
): { code: CurrencyCode; source: "phone" | "email" | "timezone" | "locale" | "default" } {
  const rawPhone = (signals.phone ?? "").replace(/[\s\-()]/g, "");
  if (rawPhone) {
    if (rawPhone.startsWith("+91") || rawPhone.startsWith("0091")) {
      return { code: "INR", source: "phone" };
    }
    if (/^[6-9]\d{9}$/.test(rawPhone)) {
      // Standard 10-digit Indian mobile number
      return { code: "INR", source: "phone" };
    }
    if (rawPhone.startsWith("+44") || rawPhone.startsWith("0044")) {
      return { code: "GBP", source: "phone" };
    }
    if (rawPhone.startsWith("+971") || rawPhone.startsWith("00971")) {
      return { code: "AED", source: "phone" };
    }
    if (rawPhone.startsWith("+966") || rawPhone.startsWith("00966")) {
      return { code: "SAR", source: "phone" };
    }
    if (rawPhone.startsWith("+61") || rawPhone.startsWith("0061")) {
      return { code: "AUD", source: "phone" };
    }
    if (rawPhone.startsWith("+65") || rawPhone.startsWith("0065")) {
      return { code: "SGD", source: "phone" };
    }
    if (rawPhone.startsWith("+81") || rawPhone.startsWith("0081")) {
      return { code: "JPY", source: "phone" };
    }
    if (rawPhone.startsWith("+92") || rawPhone.startsWith("0092")) {
      return { code: "PKR", source: "phone" };
    }
    if (rawPhone.startsWith("+880") || rawPhone.startsWith("00880")) {
      return { code: "BDT", source: "phone" };
    }
    if (
      /^\+(49|33|39|34|31|32|43|351|353|30|46|45|358)/.test(rawPhone)
    ) {
      return { code: "EUR", source: "phone" };
    }
    if (rawPhone.startsWith("+1")) {
      return { code: "USD", source: "phone" };
    }
  }

  const email = (signals.email ?? "").trim().toLowerCase();
  if (email.includes("@")) {
    const domain = email.split("@")[1] ?? "";
    if (domain.endsWith(".in") || domain.endsWith(".co.in")) {
      return { code: "INR", source: "email" };
    }
    if (domain.endsWith(".uk") || domain.endsWith(".co.uk")) {
      return { code: "GBP", source: "email" };
    }
    if (domain.endsWith(".ae")) return { code: "AED", source: "email" };
    if (domain.endsWith(".sa")) return { code: "SAR", source: "email" };
    if (domain.endsWith(".ca")) return { code: "CAD", source: "email" };
    if (domain.endsWith(".au") || domain.endsWith(".com.au")) {
      return { code: "AUD", source: "email" };
    }
    if (domain.endsWith(".sg")) return { code: "SGD", source: "email" };
    if (domain.endsWith(".jp")) return { code: "JPY", source: "email" };
    if (domain.endsWith(".pk")) return { code: "PKR", source: "email" };
    if (domain.endsWith(".bd")) return { code: "BDT", source: "email" };
    if (/\.(de|fr|es|it|nl|eu|be|at|pt|ie|se|dk|fi)$/.test(domain)) {
      return { code: "EUR", source: "email" };
    }
  }

  const tz = (signals.timezone ?? "").trim();
  if (tz) {
    if (tz === "Asia/Kolkata" || tz === "Asia/Calcutta") {
      return { code: "INR", source: "timezone" };
    }
    if (tz === "Europe/London") return { code: "GBP", source: "timezone" };
    if (tz === "Asia/Dubai") return { code: "AED", source: "timezone" };
    if (tz === "Asia/Riyadh") return { code: "SAR", source: "timezone" };
    if (tz === "Asia/Singapore") return { code: "SGD", source: "timezone" };
    if (tz === "Asia/Tokyo") return { code: "JPY", source: "timezone" };
    if (tz === "Asia/Karachi") return { code: "PKR", source: "timezone" };
    if (tz === "Asia/Dhaka") return { code: "BDT", source: "timezone" };
    if (tz.startsWith("Australia/")) return { code: "AUD", source: "timezone" };
    if (
      tz === "America/Toronto" ||
      tz === "America/Vancouver" ||
      tz === "America/Montreal"
    ) {
      return { code: "CAD", source: "timezone" };
    }
    if (tz.startsWith("Europe/")) return { code: "EUR", source: "timezone" };
  }

  const locale = (signals.locale ?? "").toUpperCase();
  if (locale.endsWith("-IN")) return { code: "INR", source: "locale" };
  if (locale.endsWith("-GB")) return { code: "GBP", source: "locale" };
  if (locale.endsWith("-AE")) return { code: "AED", source: "locale" };
  if (locale.endsWith("-SA")) return { code: "SAR", source: "locale" };
  if (locale.endsWith("-CA")) return { code: "CAD", source: "locale" };
  if (locale.endsWith("-AU")) return { code: "AUD", source: "locale" };
  if (locale.endsWith("-SG")) return { code: "SGD", source: "locale" };
  if (locale.endsWith("-JP")) return { code: "JPY", source: "locale" };
  if (locale.endsWith("-PK")) return { code: "PKR", source: "locale" };
  if (locale.endsWith("-BD")) return { code: "BDT", source: "locale" };
  if (/-(DE|FR|ES|IT|NL|BE|AT|PT|IE)$/.test(locale)) {
    return { code: "EUR", source: "locale" };
  }

  return { code: "USD", source: "default" };
}

// Active display currency state synced by CurrencyProvider (defaults to USD on SSR to prevent hydration issues)
let activeDisplayCurrency: CurrencyCode = "USD";

export function getActiveDisplayCurrency(): CurrencyCode {
  return activeDisplayCurrency;
}

export function setActiveDisplayCurrency(code: CurrencyCode) {
  activeDisplayCurrency = code;
}

/**
 * Formats a base catalog amount (stored in USD in Supabase) into the user's detected
 * or selected display currency (e.g. INR ₹2,13,360 with Indian lakh grouping).
 *
 * Pass explicitSourceOrTarget with `convert = false` if the amount is already in that currency.
 */
export function formatMoney(
  amount: number,
  displayCode: CurrencyCode = activeDisplayCurrency,
  sourceCurrency: CurrencyCode = "USD"
): string {
  const target = CURRENCIES[displayCode] ?? CURRENCIES.USD;
  const source = CURRENCIES[sourceCurrency] ?? CURRENCIES.USD;
  const converted =
    source.code === target.code
      ? amount
      : (amount / source.rateFromUsd) * target.rateFromUsd;

  const isWhole = target.decimals === 0 || Math.abs(converted % 1) < 0.005;

  return new Intl.NumberFormat(target.locale, {
    style: "currency",
    currency: target.code,
    minimumFractionDigits: isWhole ? 0 : target.decimals,
    maximumFractionDigits: target.decimals,
  }).format(target.decimals === 0 ? Math.round(converted) : converted);
}
