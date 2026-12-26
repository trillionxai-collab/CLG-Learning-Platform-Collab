import { useId, type MouseEventHandler, type ReactNode } from "react";
import { ProgressLine } from "@/components/ui/ProgressLine";
import { TapLink } from "@/components/ui/TapLink";
import { Thumbnail } from "@/components/ui/Thumbnail";

/**
 * A compact row: small picture on the left, title and details on the right.
 * The whole row is one link, laid over the rest; `extra` (under the details)
 * and `action` (at the end) sit above it, so they can be links or buttons.
 * `lg` is the wide row of My Courses and Saved on computers.
 */
export function MediaRow({
  href,
  title,
  meta,
  thumbnailPath,
  badge,
  percent = 0,
  active = false,
  extra,
  action,
  onClick,
  size = "sm",
}: {
  href: string;
  title: string;
  meta?: ReactNode;
  thumbnailPath: string | null;
  /** On the picture: a length or a lesson count. */
  badge?: string;
  percent?: number;
  /** The one that is open now. */
  active?: boolean;
  extra?: ReactNode;
  action?: ReactNode;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  size?: "sm" | "lg";
}) {
  const id = useId();
  const lg = size === "lg";
  return (
    <div
      className={`relative flex items-start gap-3 px-3 py-gutter-sm md:rounded-md md:px-gutter-sm md:py-1.5 ${
        active ? "bg-surface-container" : "hover:bg-surface-container"
      }`}
    >
      <Thumbnail
        path={thumbnailPath}
        alt=""
        className={`w-40 shrink-0 rounded ${lg ? "md:w-[246px] md:rounded-md" : ""}`}
      >
        {badge && <PictureBadge small>{badge}</PictureBadge>}
        {percent > 0 && <ProgressLine percent={percent} />}
      </Thumbnail>
      <div className="min-w-0 flex-1">
        <h3
          id={`${id}-title`}
          className={`line-clamp-2 text-title-sm font-medium text-on-surface ${lg ? "md:text-[18px] md:leading-[26px]" : ""}`}
        >
          {title}
        </h3>
        {meta && (
          <div
            id={`${id}-meta`}
            className={`text-body-sm tabular-nums text-on-surface-variant ${lg ? "md:text-[14px] md:leading-[22px]" : ""}`}
          >
            {meta}
          </div>
        )}
        {extra && <div className="relative z-10 w-fit">{extra}</div>}
      </div>
      <TapLink
        href={href}
        onClick={onClick}
        aria-labelledby={`${id}-title ${id}-meta`}
        aria-current={active ? "true" : undefined}
        className="absolute inset-0 md:rounded-md"
      />
      {action && <div className="relative z-10 shrink-0">{action}</div>}
    </div>
  );
}

/** White on black in the corner of a picture. */
export function PictureBadge({ small = false, children }: { small?: boolean; children: ReactNode }) {
  return (
    <span
      className={`absolute rounded-sm bg-on-surface/80 px-[5px] py-px text-[12px] font-medium leading-[18px] tabular-nums text-surface ${
        small ? "bottom-1 right-1" : "bottom-2 right-2"
      }`}
    >
      {children}
    </span>
  );
}
