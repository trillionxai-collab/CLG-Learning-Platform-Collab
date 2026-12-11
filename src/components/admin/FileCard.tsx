import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { formatBytes } from "@/lib/format";

const action =
  "inline-flex items-center gap-1 rounded-full border border-outline-variant px-gutter-md py-gutter-xs font-label text-label-md text-on-surface hover:bg-surface-container";

/**
 * Stitch's file card (AD2b, AD2c): a 16:9 preview with a badge such as
 * "PDF • 2.4 MB" or "11:24", the file name, the upload state and a green
 * progress bar while it uploads.
 */
export function FileCard({
  name,
  sizeBytes,
  badge,
  media,
  icon = "description",
  percent = 0,
  state,
  onReplace,
  onResume,
}: {
  name: string;
  sizeBytes: number;
  badge?: string;
  /** The preview: a cover image or the video's first frame. Without one, `icon` shows. */
  media?: ReactNode;
  icon?: string;
  percent?: number;
  state: "uploading" | "done" | "interrupted" | "saved";
  onReplace?: () => void;
  onResume?: () => void;
}) {
  const status =
    state === "uploading"
      ? `Uploading ${percent}%`
      : state === "interrupted"
        ? `Upload paused at ${percent}%`
        : state === "done"
          ? "Upload complete (100%)"
          : null;

  return (
    <section role="group" aria-label="Selected file" className="overflow-hidden rounded-md border border-outline-variant bg-surface">
      <div className="relative flex aspect-video items-center justify-center bg-surface-container">
        {media ?? <Icon name={icon} className="text-display-lg text-on-surface-variant" />}
        {badge && (
          <span className="absolute bottom-gutter-sm right-gutter-sm rounded-sm bg-secondary/80 px-gutter-xs py-0.5 font-mono text-mono-sm tabular-nums text-on-secondary">
            {badge}
          </span>
        )}
      </div>
      <div className="flex flex-col gap-gutter-sm p-gutter-md">
        <div className="min-w-0">
          <p className="truncate font-title text-title-sm text-on-surface" title={name}>
            {name}
          </p>
          <p className="font-body text-body-sm tabular-nums text-on-surface-variant">
            {formatBytes(sizeBytes)}
            {status && ` • ${status}`}
          </p>
        </div>
        {(state === "uploading" || state === "interrupted") && (
          <div
            role="progressbar"
            aria-label={`Uploading ${name}`}
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-1 overflow-hidden rounded-full bg-surface-container-high"
          >
            <div className="h-full bg-success transition-[width]" style={{ width: `${percent}%` }} />
          </div>
        )}
        {(onReplace || (state === "interrupted" && onResume)) && (
          <div className="flex flex-wrap gap-gutter-xs">
            {state === "interrupted" && onResume && (
              <button type="button" onClick={onResume} className={action}>
                <Icon name="refresh" className="text-label-md" />
                Resume upload
              </button>
            )}
            {onReplace && (
              <button type="button" onClick={onReplace} className={action}>
                <Icon name="swap_horiz" className="text-label-md" />
                Replace File
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
