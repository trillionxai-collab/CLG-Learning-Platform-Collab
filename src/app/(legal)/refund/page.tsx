import type { Metadata } from "next";
import { LegalDocument } from "@/components/LegalDocument";

export const metadata: Metadata = { title: "Refund Policy | Cannalogic Learn" };

export default function Page() {
  return <LegalDocument name="refund" title="Refund Policy" />;
}
