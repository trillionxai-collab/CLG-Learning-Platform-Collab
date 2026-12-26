import { Icon } from "@/components/ui/Icon";
import { TapLink } from "@/components/ui/TapLink";
import { Thumbnail } from "@/components/ui/Thumbnail";
import { formatClock } from "@/lib/format";

export type LessonRowState = "current" | "completed" | "open" | "free" | "locked";

const STATE_LABEL: Record<LessonRowState, string> = {
  current: "Playing now",
  completed: "Completed",
  open: "",
  free: "Free Preview",
  locked: "Locked",
};

/**
 * One playlist entry on the watch page. Every row is a link to its lesson;
 * a locked lesson opens with the unlock modal, so the gate is server-side.
 */
export function LessonRow({
  href,
  number,
  title,
  durationSeconds,
  thumbnailPath,
  state,
}: {
  href: string;
  number: number;
  title: string;
  durationSeconds: number;
  thumbnailPath: string | null;
  state: LessonRowState;
}) {
  const current = state === "current";
  const icon = current ? "play_arrow" : state === "locked" ? "lock" : state === "completed" ? "check_circle" : null;
  return (
    <li>
      <TapLink
        href={href}
        aria-current={current ? "true" : undefined}
        className={`flex items-center gap-gutter-sm p-gutter-sm ${
          current ? "bg-primary-container" : "hover:bg-surface-container-low"
        }`}
      >
        <span className="flex w-5 shrink-0 justify-center">
          {icon && (
            <Icon
              name={icon}
              filled={state === "completed"}
              className={`text-title-md ${
                current || state === "completed" ? "text-primary" : "text-on-surface-variant"
              }`}
            />
          )}
        </span>
        <Thumbnail path={thumbnailPath} alt="" className={`w-28 shrink-0 rounded-sm ${state === "locked" ? "opacity-75" : ""}`}>
          <span className="absolute bottom-1 right-1 rounded-sm bg-on-surface px-1 font-mono text-mono-sm tabular-nums text-surface">
            {formatClock(durationSeconds)}
          </span>
        </Thumbnail>
        <div className="min-w-0 flex-1">
          <p className="font-title text-title-sm text-on-surface">
            {number}. {title}
          </p>
          {STATE_LABEL[state] && (
            <p className="font-body text-body-sm text-on-surface-variant">{STATE_LABEL[state]}</p>
          )}
        </div>
      </TapLink>
    </li>
  );
}
