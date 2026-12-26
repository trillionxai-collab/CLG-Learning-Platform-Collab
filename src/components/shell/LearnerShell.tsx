import Image from "next/image";
import type { ReactNode } from "react";
import { TapLink } from "@/components/ui/TapLink";
import type { Viewer } from "@/lib/access";
import { MainNav } from "./MainNav";
import { SearchBox } from "./SearchBox";

/**
 * The frame around the learner pages. Phones: logo, name and a search icon on
 * top, the menu at the bottom. Computers: logo, search box and the learner's
 * picture on top, the menu at the side. A page with a `BackHeader` shows that
 * instead of the logo on phones.
 */
export function LearnerShell({ viewer, children }: { viewer: Viewer; children: ReactNode }) {
  const initial = (viewer.fullName || viewer.email).trim().charAt(0).toUpperCase() || "?";

  return (
    <div className="group/shell flex min-h-dvh flex-col bg-surface">
      <header className="sticky top-0 z-30 flex h-12 items-center bg-surface pl-gutter-md pr-gutter-sm max-md:group-has-data-back-header/shell:hidden md:h-14 md:gap-gutter-lg md:px-gutter-lg">
        <TapLink
          href="/"
          className="flex shrink-0 items-center gap-1.5 rounded md:w-[200px]"
          aria-label="Cannalogic home"
        >
          <Image src="/logo-mark.svg" alt="" width={32} height={32} priority className="h-7 w-7 md:h-8 md:w-8" />
          <span className="text-[18px] font-bold leading-6 tracking-[-0.4px] text-on-surface md:text-[20px]">
            Cannalogic
          </span>
        </TapLink>

        <SearchBox />

        <div className="hidden justify-end md:flex md:w-[200px]">
          <TapLink
            href="/profile"
            aria-label="Profile"
            title="Profile"
            className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-primary text-on-primary"
          >
            {viewer.avatarUrl ? (
              <Image src={viewer.avatarUrl} alt="" fill unoptimized className="object-cover" />
            ) : (
              <span className="font-label text-label-lg">{initial}</span>
            )}
          </TapLink>
        </div>
      </header>

      <div className="flex flex-1">
        <MainNav variant="rail" />
        <div className="page-fade min-w-0 flex-1">{children}</div>
      </div>
      <MainNav variant="bottom" />
    </div>
  );
}
