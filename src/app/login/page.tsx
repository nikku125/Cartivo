import { Suspense } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { LoginForm } from "@/components/auth/LoginForm";

export const metadata = {
  title: "Sign In",
};

export default function LoginPage() {
  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to access your protected Customer or Seller dashboard."
      footerText="New to Cartivo?"
      footerLinkLabel="Create an account"
      footerLinkHref="/register"
    >
      <Suspense fallback={<div className="h-56 animate-pulse rounded-2xl bg-slate-100" />}>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
