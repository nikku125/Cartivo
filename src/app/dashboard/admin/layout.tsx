"use client";

import type { ReactNode } from "react";
import { TabAuthGuard } from "@/components/auth/TabAuthGuard";

export default function AdminDashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <TabAuthGuard requiredRole="admin">{() => children}</TabAuthGuard>;
}
