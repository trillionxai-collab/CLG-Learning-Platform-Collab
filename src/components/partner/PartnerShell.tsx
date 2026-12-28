"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { NavBar } from "@/components/shell/MainNav";
import { SearchBox } from "@/components/shell/SearchBox";
import { HeaderLogo } from "@/components/ui/HeaderLogo";
import { TapLink } from "@/components/ui/TapLink";

const ITEMS = [
  { href: "/partner", label: "Home", icon: "home", match: /^\/partner$/ },
  { href: "/partner/learners", label: "Learners", icon: "group", match: /^\/partner\/learners/ },
  { href: "/partner/courses", label: "Courses", icon: "video_library", match: /^\/partner\/courses/ },
  { href: "/partner/tracking", label: "Tracking", icon: "bar_chart", match: /^\/partner\/tracking/ },
  { href: "/partner/profile", label: "You", icon: "account_circle", match: /^\/partner\/profile/ },
];
const VIDEO_PAGE = /^\/partner\/courses\/[^/]+/;

/** The frame around the affiliate pages: the learner's, with its own menu and a "Partner" label. */
export function PartnerShell({ photo, children }: { photo: string; children: ReactNode }) {
  const pathname = usePathname();
  const menu = !VIDEO_PAGE.test(pathname);

  return (
    <div className="group/shell flex min-h-dvh flex-col bg-surface">
      <header className="sticky top-0 z-30 flex h-12 items-center bg-surface pl-gutter-md pr-gutter-sm max-md:group-has-data-back-header/shell:hidden md:h-14 md:gap-gutter-lg md:px-gutter-lg">
        <TapLink
          href="/partner"
          className="flex shrink-0 items-center gap-gutter-sm rounded md:w-[250px]"
          aria-label="Cannalogic partner home"
        >
          <HeaderLogo />
          <span className="rounded-full bg-primary-container px-gutter-sm py-0.5 font-label text-label-md text-on-primary-container">
            Partner
          </span>
        </TapLink>

        <SearchBox action="/partner/learners" label="Search your learners" />

        <div className="hidden justify-end md:flex md:w-[250px]">
          <TapLink
            href="/partner/profile"
            aria-label="You"
            title="You"
            className="relative flex h-8 w-8 overflow-hidden rounded-full"
          >
            <Image src={photo} alt="" fill unoptimized className="object-cover" />
          </TapLink>
        </div>
      </header>

      <div className="flex flex-1">
        {menu && <NavBar items={ITEMS} variant="rail" pathname={pathname} />}
        <div className="page-fade min-w-0 flex-1">{children}</div>
      </div>
      {menu && <NavBar items={ITEMS} variant="bottom" pathname={pathname} />}
    </div>
  );
}
