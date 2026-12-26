import { Icon } from "./Icon";
import { TapLink } from "./TapLink";

/**
 * Back arrow and title, for a page opened from another one. On phones it takes
 * the place of the logo bar (`LearnerShell` looks for `data-back-header`).
 */
export function BackHeader({ title, href }: { title: string; href: string }) {
  return (
    <div
      data-back-header
      className="sticky top-0 z-30 flex h-12 items-center gap-gutter-sm bg-surface px-gutter-xs md:static md:h-14 md:px-0"
    >
      <TapLink
        href={href}
        aria-label="Back"
        className="flex h-10 w-10 items-center justify-center rounded-full text-on-surface hover:bg-surface-container"
      >
        <Icon name="arrow_back" />
      </TapLink>
      <h1 className="text-[18px] font-bold leading-6 text-on-surface md:text-[22px] md:leading-7">{title}</h1>
    </div>
  );
}
