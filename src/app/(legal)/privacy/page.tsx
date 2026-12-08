import type { Metadata } from "next";
import { LegalDocument } from "@/components/LegalDocument";

export const metadata: Metadata = { title: "Privacy Policy | Cannalogic Learn" };

export default function Page() {
  return <LegalDocument name="privacy" title="Privacy Policy" />;
}
