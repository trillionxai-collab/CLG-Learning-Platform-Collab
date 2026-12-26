import type { ReactNode } from "react";
import { TapLink } from "./TapLink";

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
    <TapLink
      href={href}
      aria-current={active ? "true" : undefined}
      className={`shrink-0 rounded px-gutter-md py-gutter-xs font-label text-label-lg ${
        active
          ? "bg-on-surface text-surface"
          : "bg-surface-container text-on-surface hover:bg-surface-container-high"
      }`}
    >
      {children}
    </TapLink>
  );
}

/** The row of filters on top of a learner page. It scrolls sideways when there are many. */
export function ChipNav({
  label,
  chips,
}: {
  label: string;
  chips: Array<{ href: string; label: string; active: boolean }>;
}) {
  return (
    <nav
      aria-label={label}
      className="sticky top-12 z-20 flex gap-gutter-sm overflow-x-auto bg-surface px-3 pb-3 pt-gutter-xs [scrollbar-width:none] md:top-14 md:gap-3 md:px-gutter-sm md:pt-gutter-sm"
    >
      {chips.map((chip) => (
        <TapLink
          key={chip.href}
          href={chip.href}
          aria-current={chip.active ? "true" : undefined}
          className={`shrink-0 rounded px-3 py-1.5 font-label text-label-lg ${
            chip.active
              ? "bg-on-surface text-surface"
              : "bg-surface-container text-on-surface hover:bg-surface-container-high"
          }`}
        >
          {chip.label}
        </TapLink>
      ))}
    </nav>
  );
}
