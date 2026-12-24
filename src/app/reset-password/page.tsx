import { AuthShell } from "@/components/auth/AuthShell";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";

export const metadata = {
  title: "Reset Password",
};

export default function ResetPasswordPage() {
  return (
    <AuthShell
      title="Set a new password"
      subtitle="Choose a strong password (at least 8 characters) to secure your account."
      footerText="Need help signing in?"
      footerLinkLabel="Back to Sign In"
      footerLinkHref="/login"
    >
      <ResetPasswordForm />
    </AuthShell>
  );
}
