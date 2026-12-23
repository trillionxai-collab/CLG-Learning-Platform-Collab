import { cookies } from "next/headers";
import { AuthShell } from "@/components/auth/AuthShell";
import { formatIndianMobile } from "@/lib/phone";
import { CompleteForm } from "./CompleteForm";

/** 0d. Name and password (the email was verified on 0c). */
export default async function CompletePage() {
  const phone = (await cookies()).get("signup_phone")?.value;
  return (
    <AuthShell>
      <CompleteForm phone={phone ? formatIndianMobile(phone) : null} />
    </AuthShell>
  );
}
