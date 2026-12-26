"use client";

import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { TapLink } from "@/components/ui/TapLink";

const ITEMS = [
  { href: "/", label: "Discover", icon: "explore", match: (p: string) => p === "/" || p.startsWith("/courses") },
  { href: "/my-courses", label: "My Courses", icon: "school", match: (p: string) => p.startsWith("/my-courses") },
  { href: "/saved", label: "Saved", icon: "bookmark", match: (p: string) => p.startsWith("/saved") },
];

/** The three learner destinations: a vertical rail on desktop, a bottom bar on mobile. */
export function NavLinks({ variant }: { variant: "rail" | "bottom" }) {
  const pathname = usePathname();

  return (
    <>
      {ITEMS.map((item) => {
        const active = item.match(pathname);
        const tone = active ? "text-on-surface" : "text-on-surface-variant";
        return (
          <TapLink
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={
              variant === "rail"
                ? `flex w-full flex-col items-center gap-gutter-xs rounded-md py-gutter-md ${tone} ${
                    active ? "bg-surface-container" : "hover:bg-surface-container-low"
                  }`
                : `flex flex-col items-center justify-center gap-0.5 ${tone}`
            }
          >
            <Icon
              name={item.icon}
              filled={active}
              className={variant === "rail" ? "text-headline-md" : "text-title-md"}
            />
            <span className="font-label text-label-sm">{item.label}</span>
          </TapLink>
        );
      })}
    </>
  );
}
