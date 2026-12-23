import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { formatIndianMobile } from "@/lib/phone";
import { VerifyForm } from "./VerifyForm";

/**
 * 0c. WhatsApp code for the mobile and email code. The mobile comes from the
 * `signup_phone` cookie set on 0a; `wa=failed` means the first WhatsApp send
 * did not go through.
 */
export default async function VerifyPage({ searchParams }: PageProps<"/auth/verify">) {
  const { email, wa } = await searchParams;
  const phone = (await cookies()).get("signup_phone")?.value;
  if (typeof email !== "string" || !email || !phone) redirect("/auth?tab=signup");
  return (
    <AuthShell>
      <VerifyForm email={email} phone={formatIndianMobile(phone)} whatsappSent={wa !== "failed"} />
    </AuthShell>
  );
}
