import type { Metadata } from "next";
import { LegalDocument } from "@/components/LegalDocument";

export const metadata: Metadata = { title: "Terms of Service | Cannalogic Learn" };

export default function Page() {
  return <LegalDocument name="terms" title="Terms of Service" />;
}
