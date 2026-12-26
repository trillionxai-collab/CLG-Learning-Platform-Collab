import Image from "next/image";
import type { ReactNode } from "react";
import { TapLink } from "@/components/ui/TapLink";
import type { Viewer } from "@/lib/access";
import { DropGuard } from "@/components/admin/DropGuard";
import { AdminNavLinks } from "./AdminNavLinks";

/**
 * Admin chrome. Desktop: top bar (logo, "Admin" badge, avatar) and an 80px
 * left rail. Mobile: slim top bar and a bottom nav. No notification bell in
 * Phase 1.
 */
export function AdminShell({ viewer, children }: { viewer: Viewer; children: ReactNode }) {
  const initial = (viewer.fullName || viewer.email).trim().charAt(0).toUpperCase() || "?";

  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <DropGuard />
      <header className="sticky top-0 z-30 flex h-12 items-center justify-between gap-gutter-md border-b border-outline-variant bg-surface px-gutter-md md:h-14">
        <TapLink href="/admin" className="flex shrink-0 items-center gap-gutter-xs" aria-label="Cannalogic admin home">
          <Image src="/logo-mark.svg" alt="" width={32} height={32} priority className="h-7 w-7 md:h-8 md:w-8" />
          <span className="hidden font-headline text-headline-sm tracking-tight text-on-surface md:inline">
            Cannalogic
          </span>
          <span className="rounded-full bg-secondary px-gutter-sm py-0.5 font-label text-label-md text-on-secondary">
            Admin
          </span>
        </TapLink>

        <TapLink
          href="/admin/profile"
          aria-label="Admin profile"
          title="Admin profile"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary text-on-secondary ring-2 ring-primary-container hover:ring-primary/40 md:h-8 md:w-8"
        >
          <span className="font-label text-label-md md:text-label-lg">{initial}</span>
        </TapLink>
      </header>

      <div className="flex flex-1">
        <nav
          aria-label="Main"
          className="hidden w-20 shrink-0 flex-col items-center gap-gutter-xs border-r border-outline-variant bg-surface px-gutter-xs pt-gutter-sm md:flex"
        >
          <AdminNavLinks variant="rail" />
        </nav>
        <div className="page-fade min-w-0 flex-1 pb-14 md:pb-0">{children}</div>
      </div>

      <nav
        aria-label="Bottom navigation"
        className="fixed inset-x-0 bottom-0 z-30 grid h-14 grid-cols-3 items-center border-t border-outline-variant bg-surface md:hidden"
      >
        <AdminNavLinks variant="bottom" />
      </nav>
    </div>
  );
}
