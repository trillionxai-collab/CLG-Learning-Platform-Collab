import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { TapLink } from "@/components/ui/TapLink";

/**
 * The AD2b / AD2c page: a sticky header (back arrow, title, actions), the
 * form on the left and the file card on the right. On mobile the file card
 * comes first, the header keeps one pill (`mobileAction`) and `footer`
 * holds the full buttons under the form.
 */
export function UploadPageLayout({
  title,
  backHref,
  backLabel,
  actions,
  mobileAction,
  aside,
  children,
  footer,
}: {
  title: string;
  backHref: string;
  backLabel: string;
  actions: ReactNode;
  mobileAction: ReactNode;
  aside: ReactNode;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <main className="flex flex-col pb-gutter-lg">
      <header className="sticky top-12 z-20 flex items-center gap-gutter-sm border-b border-outline-variant bg-surface px-gutter-md py-gutter-sm md:top-14 md:px-gutter-lg">
        <TapLink
          href={backHref}
          aria-label={backLabel}
          className="rounded-full p-gutter-xs text-on-surface-variant hover:bg-surface-container"
        >
          <Icon name="arrow_back" className="text-title-md" />
        </TapLink>
        <h1 className="min-w-0 flex-1 truncate font-headline text-headline-sm text-on-surface md:text-headline-lg">{title}</h1>
        <div className="hidden items-center gap-gutter-sm md:flex">{actions}</div>
        <div className="md:hidden">{mobileAction}</div>
      </header>
      <div className="grid gap-gutter-lg px-gutter-md py-gutter-lg md:px-gutter-lg lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-gutter-lg">{children}</div>
        <aside className="order-first flex flex-col gap-gutter-md lg:order-none">{aside}</aside>
      </div>
      <div className="flex flex-col gap-gutter-sm px-gutter-md md:hidden">{footer}</div>
    </main>
  );
}
