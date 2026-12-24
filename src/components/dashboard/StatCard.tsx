import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface StatCardProps {
  label: string;
  value: string;
  change?: string;
  changeType?: "positive" | "negative" | "neutral";
  icon: LucideIcon;
  iconBg?: string;
}

export function StatCard({
  label,
  value,
  change,
  changeType = "neutral",
  icon: Icon,
  iconBg = "bg-slate-100 text-slate-900",
}: StatCardProps) {
  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-5 transition-shadow hover:shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-500">{label}</p>
          <p className="mt-2 text-2xl font-extrabold tracking-tight text-slate-950">
            {value}
          </p>
        </div>
        <div
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
            iconBg
          )}
        >
          <Icon className="h-5 w-5" />
        </div>
      </div>
      {change && (
        <p
          className={cn(
            "mt-3 text-xs font-semibold",
            changeType === "positive" && "text-emerald-600",
            changeType === "negative" && "text-rose-600",
            changeType === "neutral" && "text-slate-500"
          )}
        >
          {change}
        </p>
      )}
    </div>
  );
}
