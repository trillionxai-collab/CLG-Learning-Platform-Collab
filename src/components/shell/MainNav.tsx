"use client";

import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { TapLink } from "@/components/ui/TapLink";

const ITEMS = [
  { href: "/", label: "Discover", icon: "explore", match: /^\/($|courses\/)/ },
  { href: "/my-courses", label: "My Courses", icon: "school", match: /^\/my-courses/ },
  { href: "/saved", label: "Saved", icon: "bookmark", match: /^\/saved/ },
  { href: "/profile", label: "You", icon: "account_circle", match: /^\/(profile|certificates)/ },
];
const LESSON_PAGE = /^\/courses\/[^/]+\/lessons\//;

/**
 * The learner menu: a rail at the side on computers, a bar at the bottom on
 * phones. Lesson pages have neither. The bar takes its own space instead of
 * covering the page, so nothing is left behind where it is missing.
 */
export function MainNav({ variant }: { variant: "rail" | "bottom" }) {
  const pathname = usePathname();
  if (LESSON_PAGE.test(pathname)) return null;
  return <NavBar items={ITEMS} variant={variant} pathname={pathname} />;
}

export type NavItem = { href: string; label: string; icon: string; match: RegExp };

/** The look of the menu, shared with the affiliate pages. */
export function NavBar({
  items,
  variant,
  pathname,
}: {
  items: NavItem[];
  variant: "rail" | "bottom";
  pathname: string;
}) {
  const rail = variant === "rail";

  return (
    <nav
      aria-label={rail ? "Main" : "Bottom navigation"}
      className={
        rail
          ? "sticky top-14 hidden w-20 shrink-0 flex-col self-start p-gutter-xs md:flex"
          : "sticky bottom-0 z-30 grid auto-cols-fr grid-flow-col border-t border-outline-variant bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
      }
    >
      {items.map((item) => {
        const active = item.match.test(pathname);
        return (
          <TapLink
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`flex flex-col items-center justify-center text-center text-[10px] leading-3 text-on-surface ${
              rail ? "gap-1.5 rounded-md py-gutter-md hover:bg-surface-container" : "h-13 gap-0.5"
            }`}
          >
            <Icon name={item.icon} filled={active} />
            <span className={active ? "font-medium" : ""}>{item.label}</span>
          </TapLink>
        );
      })}
    </nav>
  );
}
