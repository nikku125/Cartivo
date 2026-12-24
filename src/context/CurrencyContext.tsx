"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "@/context/AuthContext";
import {
  CURRENCIES,
  detectCurrencyFromSignals,
  formatMoney,
  isCurrencyCode,
  setActiveDisplayCurrency,
  type CurrencyCode,
  type CurrencyMeta,
} from "@/lib/currency";

const OVERRIDE_KEY_PREFIX = "cartivo_currency_pref_v1";

interface CurrencyContextValue {
  currency: CurrencyCode;
  meta: CurrencyMeta;
  detectedSource: "manual" | "phone" | "email" | "timezone" | "locale" | "default";
  setCurrency: (code: CurrencyCode) => void;
  resetToAuto: () => void;
  format: (amountUsd: number) => string;
}

const CurrencyContext = createContext<CurrencyContextValue | undefined>(undefined);

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [currency, setCurrencyState] = useState<CurrencyCode>("USD");
  const [detectedSource, setDetectedSource] =
    useState<CurrencyContextValue["detectedSource"]>("default");

  const storageKey = user?.id
    ? `${OVERRIDE_KEY_PREFIX}_${user.id}`
    : `${OVERRIDE_KEY_PREFIX}_tab`;

  useEffect(() => {
    let manual: CurrencyCode | null = null;
    try {
      const saved = window.sessionStorage.getItem(storageKey);
      if (isCurrencyCode(saved)) manual = saved;
    } catch {}

    if (manual) {
      setActiveDisplayCurrency(manual);
      setCurrencyState(manual);
      setDetectedSource("manual");
      return;
    }

    let timezone: string | null = null;
    let locale: string | null = null;
    try {
      timezone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
      locale = navigator.language ?? null;
    } catch {}

    const detected = detectCurrencyFromSignals({
      phone: user?.phone ?? null,
      email: user?.email ?? null,
      timezone,
      locale,
    });

    setActiveDisplayCurrency(detected.code);
    setCurrencyState(detected.code);
    setDetectedSource(detected.source);
  }, [user?.id, user?.phone, user?.email, storageKey]);

  const setCurrency = useCallback(
    (code: CurrencyCode) => {
      try {
        window.sessionStorage.setItem(storageKey, code);
      } catch {}
      setActiveDisplayCurrency(code);
      setCurrencyState(code);
      setDetectedSource("manual");
    },
    [storageKey]
  );

  const resetToAuto = useCallback(() => {
    try {
      window.sessionStorage.removeItem(storageKey);
    } catch {}
    let timezone: string | null = null;
    let locale: string | null = null;
    try {
      timezone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
      locale = navigator.language ?? null;
    } catch {}
    const detected = detectCurrencyFromSignals({
      phone: user?.phone ?? null,
      email: user?.email ?? null,
      timezone,
      locale,
    });
    setActiveDisplayCurrency(detected.code);
    setCurrencyState(detected.code);
    setDetectedSource(detected.source);
  }, [storageKey, user?.phone, user?.email]);

  const format = useCallback(
    (amountUsd: number) => formatMoney(amountUsd, currency, "USD"),
    [currency]
  );

  // Sync module state immediately during render so child formatCurrency() calls always match
  setActiveDisplayCurrency(currency);

  return (
    <CurrencyContext.Provider
      value={{
        currency,
        meta: CURRENCIES[currency],
        detectedSource,
        setCurrency,
        resetToAuto,
        format,
      }}
    >
      {children}
    </CurrencyContext.Provider>
  );
}

export function useCurrency() {
  const ctx = useContext(CurrencyContext);
  if (!ctx) {
    throw new Error("useCurrency must be used within a CurrencyProvider");
  }
  return ctx;
}
