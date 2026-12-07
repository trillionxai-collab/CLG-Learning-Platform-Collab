import Link from "next/link";
import type { ReactNode } from "react";

/** Filter chip: a link, so filtering works without client JavaScript. */
export function ChipLink({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={`shrink-0 rounded px-gutter-md py-gutter-xs font-label text-label-lg ${
        active
          ? "bg-on-surface text-surface"
          : "bg-surface-container text-on-surface hover:bg-surface-container-high"
      }`}
    >
      {children}
    </Link>
  );
}
