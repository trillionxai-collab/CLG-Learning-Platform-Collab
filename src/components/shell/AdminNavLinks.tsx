"use client";

import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { TapLink } from "@/components/ui/TapLink";

// Shares and Affiliates arrive in Phase 2.
const ITEMS = [
  { href: "/admin", label: "Overview", icon: "dashboard", exact: true },
  { href: "/admin/content", label: "Content", icon: "video_library", exact: false },
  { href: "/admin/users", label: "Users", icon: "manage_accounts", exact: false },
];

/** The admin destinations: a vertical rail on desktop, a bottom bar on mobile. */
export function AdminNavLinks({ variant }: { variant: "rail" | "bottom" }) {
  const pathname = usePathname();

  return (
    <>
      {ITEMS.map((item) => {
        const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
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
