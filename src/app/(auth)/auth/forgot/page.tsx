import { AuthShell } from "@/components/auth/AuthShell";
import { ForgotForm } from "./ForgotForm";

/** 0b. Reset password with an email code or a WhatsApp code to the mobile. */
export default function ForgotPage() {
  return (
    <AuthShell>
      <ForgotForm />
    </AuthShell>
  );
}
