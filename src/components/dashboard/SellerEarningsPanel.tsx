"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowDownToLine,
  Building2,
  CheckCircle2,
  Clock,
  IndianRupee,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Star,
  Trash2,
  Wallet,
} from "lucide-react";
import { StatCard } from "@/components/dashboard/StatCard";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { tabFetch } from "@/lib/supabase/client";
import { cn, formatCurrency } from "@/lib/utils";

interface PayoutSummary {
  gross_sales: number;
  total_commission: number;
  total_earnings: number;
  cod_pending_amount: number;
  online_pending_amount: number;
  pending_payouts: number;
  completed_payouts: number;
  available_balance: number;
  active_commission_rate: number;
}

interface PaymentMethodRow {
  id: string;
  method_type: "upi" | "bank_account";
  label: string | null;
  upi_id: string | null;
  account_holder_name: string | null;
  bank_name: string | null;
  account_number_last4: string | null;
  ifsc_code: string | null;
  is_default: boolean;
  is_verified: boolean;
}

interface PayoutRow {
  id: string;
  payout_number: string;
  payout_mode: string;
  status: string;
  currency: string;
  amount: number;
  destination_snapshot: Record<string, string> | null;
  utr_number: string | null;
  razorpay_payout_id: string | null;
  notes: string | null;
  failure_reason: string | null;
  requested_at: string;
  completed_at: string | null;
}

interface LedgerRow {
  id: string;
  order_id: string;
  product_name: string;
  quantity: number;
  line_total: number;
  commission_rate: number;
  commission_amount: number;
  seller_earnings: number;
  earnings_status: string;
  fulfillment_status: string;
  created_at: string;
  orders:
    | { order_number: string; payment_method: string; payment_status: string }
    | { order_number: string; payment_method: string; payment_status: string }[]
    | null;
}

function payoutStatusVariant(status: string) {
  switch (status) {
    case "completed":
      return "emerald";
    case "processing":
      return "blue";
    case "requested":
      return "amber";
    default:
      return "rose";
  }
}

function earningsStatusVariant(status: string) {
  switch (status) {
    case "eligible":
    case "paid_out":
      return "emerald";
    case "pending_payment":
      return "amber";
    default:
      return "rose";
  }
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatDestination(snap: Record<string, string> | null) {
  if (!snap) return "—";
  if (snap.method_type === "upi") {
    return `UPI: ${snap.upi_id ?? "—"}`;
  }
  return `${snap.bank_name ?? "Bank"} ••••${snap.account_number_last4 ?? "XXXX"}`;
}

export function SellerEarningsPanel() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [summary, setSummary] = useState<PayoutSummary>({
    gross_sales: 0,
    total_commission: 0,
    total_earnings: 0,
    cod_pending_amount: 0,
    online_pending_amount: 0,
    pending_payouts: 0,
    completed_payouts: 0,
    available_balance: 0,
    active_commission_rate: 10,
  });
  const [methods, setMethods] = useState<PaymentMethodRow[]>([]);
  const [payouts, setPayouts] = useState<PayoutRow[]>([]);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);

  // Add payment method form
  const [showAddMethod, setShowAddMethod] = useState(false);
  const [methodType, setMethodType] = useState<"upi" | "bank_account">("upi");
  const [label, setLabel] = useState("");
  const [upiId, setUpiId] = useState("");
  const [accountHolderName, setAccountHolderName] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [ifscCode, setIfscCode] = useState("");
  const [savingMethod, setSavingMethod] = useState(false);
  const [removingMethodId, setRemovingMethodId] = useState<string | null>(null);

  // Edit payment method state (triggers automatic DB reverification on change)
  const [editingMethod, setEditingMethod] = useState<PaymentMethodRow | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editUpiId, setEditUpiId] = useState("");
  const [editHolderName, setEditHolderName] = useState("");
  const [editBankName, setEditBankName] = useState("");
  const [editAccountNumber, setEditAccountNumber] = useState("");
  const [editIfscCode, setEditIfscCode] = useState("");
  const [updatingMethod, setUpdatingMethod] = useState(false);

  // Payout request form
  const [selectedMethodId, setSelectedMethodId] = useState("");
  const [payoutAmount, setPayoutAmount] = useState("");
  const [payoutNotes, setPayoutNotes] = useState("");
  const [requestingPayout, setRequestingPayout] = useState(false);
  const payoutIdemRef = useRef<string>("");

  const resetIdemKey = () => {
    payoutIdemRef.current =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `pay-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  };

  useEffect(() => {
    resetIdemKey();
  }, []);

  const loadData = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await tabFetch("/api/seller/payouts", { cache: "no-store" });
        const data = (await res.json()) as {
          error?: string;
          summary?: PayoutSummary;
          payouts?: PayoutRow[];
          paymentMethods?: PaymentMethodRow[];
          earningsLedger?: LedgerRow[];
        };

        if (!res.ok) {
          showToast(data.error || "Could not load earnings data.", "info");
          return;
        }

        if (data.summary) setSummary(data.summary);
        setPayouts(data.payouts ?? []);
        const nextMethods = data.paymentMethods ?? [];
        setMethods(nextMethods);
        setLedger(data.earningsLedger ?? []);
        setSelectedMethodId((prev) => {
          if (prev && nextMethods.some((m) => m.id === prev)) return prev;
          return nextMethods.find((m) => m.is_default)?.id ?? nextMethods[0]?.id ?? "";
        });
      } catch {
        showToast("Network error loading seller earnings.", "info");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAddMethod = async (e: FormEvent) => {
    e.preventDefault();
    if (savingMethod) return;
    setSavingMethod(true);
    try {
      const payload =
        methodType === "upi"
          ? { methodType, label: label.trim() || undefined, upiId: upiId.trim() }
          : {
              methodType,
              label: label.trim() || undefined,
              accountHolderName: accountHolderName.trim(),
              bankName: bankName.trim(),
              accountNumber: accountNumber.trim(),
              ifscCode: ifscCode.trim().toUpperCase(),
            };

      const res = await tabFetch("/api/seller/payment-methods", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        showToast(data.error || "Could not save payout method.", "info");
        return;
      }

      showToast("Payout method saved. Admin verification is required before payouts.");
      setShowAddMethod(false);
      setLabel("");
      setUpiId("");
      setAccountHolderName("");
      setBankName("");
      setAccountNumber("");
      setIfscCode("");
      await loadData(true);
    } catch {
      showToast("Network error saving payout method.", "info");
    } finally {
      setSavingMethod(false);
    }
  };

  const openEditMethod = (method: PaymentMethodRow) => {
    setEditingMethod(method);
    setEditLabel(method.label ?? "");
    setEditUpiId(method.upi_id ?? "");
    setEditHolderName(method.account_holder_name ?? "");
    setEditBankName(method.bank_name ?? "");
    setEditAccountNumber("");
    setEditIfscCode(method.ifsc_code ?? "");
  };

  const handleSaveEditMethod = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingMethod || updatingMethod) return;
    setUpdatingMethod(true);
    try {
      const payload =
        editingMethod.method_type === "upi"
          ? {
              id: editingMethod.id,
              label: editLabel.trim() || undefined,
              upiId: editUpiId.trim(),
            }
          : {
              id: editingMethod.id,
              label: editLabel.trim() || undefined,
              accountHolderName: editHolderName.trim(),
              bankName: editBankName.trim(),
              accountNumber: editAccountNumber.trim() || undefined,
              ifscCode: editIfscCode.trim().toUpperCase(),
            };

      const res = await tabFetch("/api/seller/payment-methods", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        error?: string;
        reverificationRequired?: boolean;
      };
      if (!res.ok) {
        showToast(data.error || "Could not update payout method.", "info");
        return;
      }

      showToast(
        data.reverificationRequired
          ? "Payout details updated. Verification reset — admin must reverify before payouts."
          : "Payout method updated.",
        data.reverificationRequired ? "info" : undefined
      );
      setEditingMethod(null);
      await loadData(true);
    } catch {
      showToast("Network error updating payout method.", "info");
    } finally {
      setUpdatingMethod(false);
    }
  };

  const handleSetDefault = async (id: string) => {
    const res = await tabFetch("/api/seller/payment-methods", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, isDefault: true }),
    });
    if (res.ok) {
      showToast("Default payout method updated.");
      await loadData(true);
    }
  };

  const handleDeleteMethod = async (id: string) => {
    setRemovingMethodId(id);
    try {
      const res = await tabFetch(
        `/api/seller/payment-methods?id=${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        showToast("Payout method removed.", "info");
        await loadData(true);
      }
    } finally {
      setRemovingMethodId(null);
    }
  };

  const handleRequestPayout = async (e: FormEvent) => {
    e.preventDefault();
    if (requestingPayout) return;
    const amt = Number(payoutAmount);
    const chosenMethod = methods.find((m) => m.id === selectedMethodId);
    if (!chosenMethod) {
      showToast("Add or select a payout method first.", "info");
      return;
    }
    if (!chosenMethod.is_verified) {
      showToast(
        "This payout method must be verified by an admin before requesting a payout.",
        "info"
      );
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast("Enter a valid payout amount.", "info");
      return;
    }
    if (amt > Number(summary.available_balance)) {
      showToast(
        `Amount cannot exceed your available balance (${formatCurrency(Number(summary.available_balance))}).`,
        "info"
      );
      return;
    }

    setRequestingPayout(true);
    try {
      const res = await tabFetch("/api/seller/payouts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentMethodId: selectedMethodId,
          amount: amt,
          idempotencyKey: payoutIdemRef.current,
          notes: payoutNotes.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        payout?: { payout_number: string };
      };

      if (!res.ok) {
        showToast(data.error || "Could not request payout.", "info");
        return;
      }

      showToast(
        `Payout request ${data.payout?.payout_number ?? ""} submitted (pending verification).`
      );
      setPayoutAmount("");
      setPayoutNotes("");
      resetIdemKey();
      await loadData(true);
    } catch {
      showToast("Network error requesting payout.", "info");
    } finally {
      setRequestingPayout(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-20">
        <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header row with sync */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4">
        <div>
          <p className="text-sm font-bold text-slate-950">
            Centralized Settlement &amp; Payouts
          </p>
          <p className="text-xs text-slate-500">
            Active platform commission:{" "}
            <strong className="text-slate-900">
              {Number(summary.active_commission_rate).toFixed(2)}%
            </strong>{" "}
            (configured dynamically in Supabase · Mode: Manual payouts, Razorpay Route ready).
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => loadData(true)}
          disabled={refreshing}
        >
          <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
          Refresh Ledger
        </Button>
      </div>

      {/* 4 Financial Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Verified Earnings"
          value={formatCurrency(Number(summary.total_earnings))}
          change={`Gross ${formatCurrency(Number(summary.gross_sales))} · Fee ${formatCurrency(Number(summary.total_commission))}`}
          changeType="positive"
          icon={Wallet}
          iconBg="bg-blue-50 text-blue-700"
        />
        <StatCard
          label="Available Balance"
          value={formatCurrency(Number(summary.available_balance))}
          change="Ready to request payout"
          changeType="positive"
          icon={ArrowDownToLine}
          iconBg="bg-emerald-50 text-emerald-700"
        />
        <StatCard
          label="Pending Payouts"
          value={formatCurrency(Number(summary.pending_payouts))}
          change="Awaiting admin verification"
          icon={Clock}
          iconBg="bg-amber-50 text-amber-700"
        />
        <StatCard
          label="Completed Payouts"
          value={formatCurrency(Number(summary.completed_payouts))}
          change="Verified with UTR / ref"
          changeType="positive"
          icon={CheckCircle2}
          iconBg="bg-slate-100 text-slate-900"
        />
      </div>

      {/* Separate Pending COD & Unpaid Online Notice */}
      {(Number(summary.cod_pending_amount) > 0 ||
        Number(summary.online_pending_amount) > 0) && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs">
            <span className="font-semibold text-amber-900">
              COD Earnings (Awaiting Cash Collection)
            </span>
            <span className="text-sm font-extrabold text-amber-950">
              {formatCurrency(Number(summary.cod_pending_amount))}
            </span>
          </div>
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
            <span className="font-semibold text-slate-700">
              Online UPI Earnings (Awaiting Payment Verification)
            </span>
            <span className="text-sm font-extrabold text-slate-950">
              {formatCurrency(Number(summary.online_pending_amount))}
            </span>
          </div>
        </div>
      )}

      {/* Split: Payout Methods + Request Payout */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Saved Payout Destinations */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-950">
                Payout Methods (UPI &amp; Bank)
              </h2>
              <p className="text-xs text-slate-500">
                Never enter UPI PINs or OTPs. Bank numbers are masked automatically.
              </p>
            </div>
            <Button
              size="sm"
              variant={showAddMethod ? "outline" : "primary"}
              onClick={() => setShowAddMethod((prev) => !prev)}
            >
              <Plus className="h-4 w-4" />
              {showAddMethod ? "Close" : "Add Method"}
            </Button>
          </div>

          {showAddMethod && (
            <form
              onSubmit={handleAddMethod}
              className="mb-5 space-y-3 rounded-2xl border border-slate-200 bg-[#f7f7f5] p-4"
            >
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMethodType("upi")}
                  className={cn(
                    "inline-flex h-10 items-center justify-center gap-2 rounded-xl border text-xs font-bold transition-colors",
                    methodType === "upi"
                      ? "border-slate-950 bg-slate-950 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  )}
                >
                  <Smartphone className="h-4 w-4" />
                  UPI ID
                </button>
                <button
                  type="button"
                  onClick={() => setMethodType("bank_account")}
                  className={cn(
                    "inline-flex h-10 items-center justify-center gap-2 rounded-xl border text-xs font-bold transition-colors",
                    methodType === "bank_account"
                      ? "border-slate-950 bg-slate-950 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  )}
                >
                  <Building2 className="h-4 w-4" />
                  Bank Account
                </button>
              </div>

              <Input
                label="Label (optional)"
                placeholder={
                  methodType === "upi" ? "Primary Business UPI" : "HDFC Current A/C"
                }
                value={label}
                onChange={(e) => setLabel(e.target.value)}
              />

              {methodType === "upi" ? (
                <Input
                  label="UPI ID (VPA)"
                  required
                  placeholder="yourstore@okaxis"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="Account Holder Name"
                    required
                    placeholder="Full name as on bank"
                    value={accountHolderName}
                    onChange={(e) => setAccountHolderName(e.target.value)}
                  />
                  <Input
                    label="Bank Name"
                    required
                    placeholder="HDFC Bank"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                  />
                  <Input
                    label="Account Number"
                    required
                    inputMode="numeric"
                    placeholder="9–18 digits"
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                  />
                  <Input
                    label="IFSC Code"
                    required
                    placeholder="HDFC0001234"
                    value={ifscCode}
                    onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                  />
                </div>
              )}

              <div className="flex justify-end">
                <Button type="submit" size="sm" disabled={savingMethod}>
                  {savingMethod ? "Saving..." : "Save Payout Method"}
                </Button>
              </div>
            </form>
          )}

          {methods.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 px-5 py-8 text-center text-xs text-slate-500">
              No payout destination added yet. Add your UPI ID or bank account to receive payouts.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {methods.map((m) => (
                <li
                  key={m.id}
                  className={cn(
                    "flex items-center justify-between gap-3 rounded-xl border px-4 py-3",
                    m.is_default
                      ? "border-blue-200 bg-blue-50/40"
                      : "border-slate-200 bg-white"
                  )}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                      {m.method_type === "upi" ? (
                        <Smartphone className="h-4 w-4" />
                      ) : (
                        <Building2 className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-sm font-bold text-slate-950">
                          {m.label ?? (m.method_type === "upi" ? "UPI ID" : m.bank_name)}
                        </p>
                        {m.is_default && <Badge variant="blue">Default</Badge>}
                        {m.is_verified ? (
                          <Badge variant="emerald">
                            <ShieldCheck className="mr-1 h-3 w-3" />
                            Verified
                          </Badge>
                        ) : (
                          <Badge variant="amber">Pending Verification</Badge>
                        )}
                      </div>
                      <p className="truncate font-mono text-xs text-slate-600">
                        {m.method_type === "upi"
                          ? m.upi_id
                          : `${m.bank_name} · ••••${m.account_number_last4} · ${m.ifsc_code}`}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditMethod(m)}
                      title="Edit payout details (resets verification)"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    {!m.is_default && (
                      <button
                        type="button"
                        onClick={() => handleSetDefault(m.id)}
                        title="Set as default"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-blue-700"
                      >
                        <Star className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={removingMethodId === m.id}
                      onClick={() => handleDeleteMethod(m.id)}
                      title="Remove payout method"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Request Manual Payout */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5">
          <h2 className="text-base font-bold text-slate-950">
            Request Payout
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Payouts remain <strong>requested</strong> until verified manually with a UTR or transfer ID.
          </p>

          <form onSubmit={handleRequestPayout} className="mt-4 space-y-3">
            <div className="space-y-1.5">
              <label
                htmlFor="payout-method-select"
                className="block text-sm font-medium text-slate-800"
              >
                Destination
              </label>
              <select
                id="payout-method-select"
                value={selectedMethodId}
                onChange={(e) => setSelectedMethodId(e.target.value)}
                disabled={methods.length === 0}
                className="h-10.5 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none disabled:bg-slate-50"
              >
                {methods.length === 0 ? (
                  <option value="">Add a UPI ID or bank account first</option>
                ) : (
                  methods.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.method_type === "upi"
                        ? `UPI — ${m.upi_id}`
                        : `${m.bank_name} ••••${m.account_number_last4}`}
                      {m.is_verified ? " (Verified)" : " (Pending verification)"}
                    </option>
                  ))
                )}
              </select>
              {(() => {
                const chosen = methods.find((m) => m.id === selectedMethodId);
                if (chosen && !chosen.is_verified) {
                  return (
                    <p className="text-[11px] font-medium text-amber-700">
                      This payout method requires admin verification before you can submit a payout request.
                    </p>
                  );
                }
                return null;
              })()}
            </div>

            <Input
              label={`Amount (Available: ${formatCurrency(Number(summary.available_balance))})`}
              type="number"
              step="0.01"
              min="0.01"
              max={Math.max(0.01, Number(summary.available_balance))}
              placeholder="0.00"
              value={payoutAmount}
              onChange={(e) => setPayoutAmount(e.target.value)}
              disabled={Number(summary.available_balance) <= 0}
            />

            <Input
              label="Notes (optional)"
              placeholder="Settlement note"
              value={payoutNotes}
              onChange={(e) => setPayoutNotes(e.target.value)}
            />

            <Button
              type="submit"
              className="w-full"
              disabled={
                requestingPayout ||
                methods.length === 0 ||
                !methods.find((m) => m.id === selectedMethodId)?.is_verified ||
                Number(summary.available_balance) <= 0
              }
            >
              {requestingPayout ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Submitting...
                </>
              ) : (
                <>
                  <IndianRupee className="h-4 w-4" />
                  Request Manual Payout
                </>
              )}
            </Button>
          </form>
        </section>
      </div>

      {/* Edit Payout Method Modal */}
      {editingMethod && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
            onClick={() => !updatingMethod && setEditingMethod(null)}
          />
          <form
            onSubmit={handleSaveEditMethod}
            className="relative z-10 w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <div>
              <h3 className="text-lg font-bold text-slate-950">
                Edit Payout Method
              </h3>
              <p className="mt-1 text-xs text-amber-700">
                Changing UPI or bank details automatically resets verification. An admin must reverify this method before payouts can be requested.
              </p>
            </div>
            <Input
              label="Label"
              value={editLabel}
              onChange={(e) => setEditLabel(e.target.value)}
            />
            {editingMethod.method_type === "upi" ? (
              <Input
                label="UPI ID"
                required
                placeholder="store@okaxis"
                value={editUpiId}
                onChange={(e) => setEditUpiId(e.target.value)}
              />
            ) : (
              <>
                <Input
                  label="Account holder name"
                  required
                  value={editHolderName}
                  onChange={(e) => setEditHolderName(e.target.value)}
                />
                <Input
                  label="Bank name"
                  required
                  value={editBankName}
                  onChange={(e) => setEditBankName(e.target.value)}
                />
                <Input
                  label="New account number (leave blank to keep current)"
                  placeholder={`Currently ending in ${editingMethod.account_number_last4 ?? "XXXX"}`}
                  value={editAccountNumber}
                  onChange={(e) => setEditAccountNumber(e.target.value)}
                />
                <Input
                  label="IFSC code"
                  required
                  value={editIfscCode}
                  onChange={(e) => setEditIfscCode(e.target.value.toUpperCase())}
                />
              </>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={updatingMethod}
                onClick={() => setEditingMethod(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={updatingMethod}>
                {updatingMethod ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Payout Transaction History */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-bold text-slate-950">
            Payout Transaction History
          </h2>
        </div>
        {payouts.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-slate-500">
            No payout transactions yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="bg-slate-50 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                <tr>
                  <th className="px-5 py-3">Payout ID</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Destination</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3">UTR / Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payouts.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3 font-mono text-xs font-bold text-slate-900">
                      {p.payout_number}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {formatDate(p.requested_at)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {formatDestination(p.destination_snapshot)}
                    </td>
                    <td className="px-4 py-3 text-xs capitalize text-slate-500">
                      {p.payout_mode.replaceAll("_", " ")}
                    </td>
                    <td className="px-4 py-3 font-bold text-slate-950">
                      {formatCurrency(Number(p.amount))}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={payoutStatusVariant(p.status)}
                        className="capitalize"
                      >
                        {p.status}
                      </Badge>
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-600">
                      {p.utr_number ?? p.razorpay_payout_id ?? "Pending"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Per-Item Commission & Seller Earnings Ledger */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-bold text-slate-950">
            Order Earnings &amp; Commission Breakdown
          </h2>
          <p className="text-xs text-slate-500">
            Commission and net seller earnings are snapshotted separately for every order item.
          </p>
        </div>
        {ledger.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-slate-500">
            No order earnings recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-slate-50 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                <tr>
                  <th className="px-5 py-3">Order</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3">Gross Sale</th>
                  <th className="px-4 py-3">Commission</th>
                  <th className="px-4 py-3">Net Earnings</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ledger.map((row) => {
                  const ord = Array.isArray(row.orders)
                    ? row.orders[0]
                    : row.orders;
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3 font-mono text-xs font-bold text-slate-900">
                        {ord?.order_number ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-800">
                        <span className="font-semibold">{row.product_name}</span>{" "}
                        <span className="text-slate-400">× {row.quantity}</span>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className="font-semibold uppercase text-slate-700">
                          {ord?.payment_method ?? "—"}
                        </span>{" "}
                        <span className="text-slate-400">
                          ({(ord?.payment_status ?? "pending").replaceAll("_", " ")})
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold text-slate-900">
                        {formatCurrency(Number(row.line_total))}
                      </td>
                      <td className="px-4 py-3 text-xs text-rose-600">
                        -{formatCurrency(Number(row.commission_amount))}{" "}
                        <span className="text-[11px] text-slate-400">
                          ({Number(row.commission_rate)}%)
                        </span>
                      </td>
                      <td className="px-4 py-3 font-bold text-emerald-700">
                        {formatCurrency(Number(row.seller_earnings))}
                      </td>
                      <td className="px-5 py-3">
                        <Badge
                          variant={earningsStatusVariant(row.earnings_status)}
                          className="capitalize"
                        >
                          {row.earnings_status.replaceAll("_", " ")}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
