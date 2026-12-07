import { redirect } from "next/navigation";
import { VerifyForm } from "./VerifyForm";

/** 0c. Email code verification (Phase 1: email only, no SMS). */
export default async function VerifyPage({ searchParams }: PageProps<"/auth/verify">) {
  const { email } = await searchParams;
  if (typeof email !== "string" || !email) redirect("/auth?tab=signup");
  return <VerifyForm email={email} />;
}
