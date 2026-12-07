import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import type { Viewer } from "@/lib/access";
import { NavLinks } from "./NavLinks";

/**
 * Learner chrome. Desktop: top bar (logo, search, avatar) and an 80px left
 * rail. Mobile: slim top bar and a bottom nav; Profile is the avatar.
 * Search is a plain GET form to Discover, so it needs no client JavaScript.
 */
export function LearnerShell({ viewer, children }: { viewer: Viewer; children: ReactNode }) {
  const initial = (viewer.fullName || viewer.email).trim().charAt(0).toUpperCase() || "?";

  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <header className="sticky top-0 z-30 flex h-12 items-center gap-gutter-sm border-b border-outline-variant bg-surface px-gutter-md md:h-14 md:gap-gutter-md">
        <Link href="/" className="flex shrink-0 items-center gap-gutter-xs" aria-label="Cannalogic home">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-on-primary md:h-8 md:w-8">
            <Icon name="eco" className="text-title-sm md:text-title-md" />
          </span>
          <span className="hidden font-headline text-headline-sm tracking-tight text-on-surface md:inline">
            Cannalogic
          </span>
        </Link>

        <form action="/" method="get" role="search" className="mx-auto flex min-w-0 max-w-xl flex-1 overflow-hidden rounded-full border border-outline-variant bg-surface focus-within:border-primary">
          <input
            type="search"
            name="q"
            aria-label="Search courses"
            placeholder="Search courses"
            className="min-w-0 flex-1 bg-transparent px-gutter-md py-gutter-xs text-body-md text-on-surface placeholder:text-outline focus:outline-none"
          />
          <button
            type="submit"
            aria-label="Search"
            className="flex items-center justify-center border-l border-outline-variant bg-surface-container-low px-gutter-md text-on-surface hover:bg-surface-container"
          >
            <Icon name="search" className="text-title-md" />
          </button>
        </form>

        <Link
          href="/profile"
          aria-label="Profile"
          title="Profile"
          className="relative flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary text-on-primary hover:ring-2 hover:ring-primary/30 md:h-8 md:w-8"
        >
          {viewer.avatarUrl ? (
            <Image src={viewer.avatarUrl} alt="" fill unoptimized className="object-cover" />
          ) : (
            <span className="font-label text-label-md md:text-label-lg">{initial}</span>
          )}
        </Link>
      </header>

      <div className="flex flex-1">
        <nav
          aria-label="Main"
          className="hidden w-20 shrink-0 flex-col items-center gap-gutter-xs border-r border-outline-variant bg-surface px-gutter-xs pt-gutter-sm md:flex"
        >
          <NavLinks variant="rail" />
        </nav>
        <div className="min-w-0 flex-1 pb-14 md:pb-0">{children}</div>
      </div>

      <nav
        aria-label="Bottom navigation"
        className="fixed inset-x-0 bottom-0 z-30 grid h-14 grid-cols-3 items-center border-t border-outline-variant bg-surface md:hidden"
      >
        <NavLinks variant="bottom" />
      </nav>
    </div>
  );
}
