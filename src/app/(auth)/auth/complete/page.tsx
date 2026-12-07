import { cookies } from "next/headers";
import { formatIndianMobile } from "@/lib/phone";
import { CompleteForm } from "./CompleteForm";

/** 0d. Name and password (the email was verified on 0c). */
export default async function CompletePage() {
  const phone = (await cookies()).get("signup_phone")?.value;
  return <CompleteForm phone={phone ? formatIndianMobile(phone) : null} />;
}
