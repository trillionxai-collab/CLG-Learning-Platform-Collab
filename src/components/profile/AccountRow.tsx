import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { TapLink } from "@/components/ui/TapLink";

export const accountRowClass =
  "tap flex w-full items-center gap-5 px-gutter-md py-[13px] text-left text-[15px] leading-5 text-on-surface hover:bg-surface-container md:rounded-md md:px-gutter-sm";

/** What a row of You shows: icon, name, a small line under it, and what comes at the end. */
export function AccountRowContent({
  icon,
  label,
  detail,
  end = <Icon name="chevron_right" className="text-on-surface-variant" />,
}: {
  icon: string;
  label: string;
  detail?: string;
  end?: ReactNode;
}) {
  return (
    <>
      <Icon name={icon} />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2">{label}</span>
        {detail && <span className="block text-body-sm tabular-nums text-on-surface-variant">{detail}</span>}
      </span>
      {end}
    </>
  );
}

export function AccountLink({ href, ...content }: { href: string; icon: string; label: string; detail?: string }) {
  return (
    <TapLink href={href} className={accountRowClass}>
      <AccountRowContent {...content} />
    </TapLink>
  );
}
