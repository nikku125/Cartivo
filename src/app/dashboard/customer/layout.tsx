"use client";

import type { ReactNode } from "react";
import { TabAuthGuard } from "@/components/auth/TabAuthGuard";

export default function CustomerDashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <TabAuthGuard requiredRole="customer">{() => children}</TabAuthGuard>;
}
