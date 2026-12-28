import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PartnerShell } from "@/components/partner/PartnerShell";
import { demoOn } from "@/lib/demo";
import { partner } from "@/lib/partner-demo";

export const metadata: Metadata = { title: "Cannalogic Partner (demo)", robots: { index: false } };
// Times such as "2 hours ago" are worked out on each visit.
export const dynamic = "force-dynamic";

/** The affiliate pages. Sample data only for now, so they exist only where the demo is on. */
export default function PartnerLayout({ children }: LayoutProps<"/partner">) {
  if (!demoOn()) notFound();
  return <PartnerShell photo={partner.photo}>{children}</PartnerShell>;
}
