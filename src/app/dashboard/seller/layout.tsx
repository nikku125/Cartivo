"use client";

import type { ReactNode } from "react";
import { TabAuthGuard } from "@/components/auth/TabAuthGuard";

export default function SellerDashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <TabAuthGuard requiredRole="seller">{() => children}</TabAuthGuard>;
}
