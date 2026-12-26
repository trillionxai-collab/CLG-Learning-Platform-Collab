import type { ReactNode } from "react";
import { BackHeader } from "@/components/ui/BackHeader";

/** The frame of a page opened from You: back arrow, title, and a form (`rows`: a list, edge to edge). */
export function SettingPage({ title, rows = false, children }: { title: string; rows?: boolean; children: ReactNode }) {
  return (
    <main className="max-w-[520px] pb-gutter-xl md:pl-gutter-md md:pr-gutter-lg">
      <BackHeader title={title} href="/profile" />
      <div className={rows ? "" : "flex flex-col gap-gutter-md px-gutter-md pt-gutter-sm md:px-gutter-sm"}>{children}</div>
    </main>
  );
}
