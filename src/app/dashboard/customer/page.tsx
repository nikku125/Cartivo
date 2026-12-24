import { Suspense } from "react";
import { CustomerDashboardClient } from "@/components/dashboard/CustomerDashboardClient";

export const metadata = {
  title: "Customer Dashboard",
};

export default function CustomerDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f7f7f5] p-8">
          <div className="h-12 w-64 animate-pulse rounded-xl bg-slate-200" />
        </div>
      }
    >
      <CustomerDashboardClient />
    </Suspense>
  );
}
