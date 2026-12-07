import { SaveButton } from "@/components/course/SaveButton";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Thumbnail } from "@/components/ui/Thumbnail";
import { formatClock, formatDuration, lessonCountLabel } from "@/lib/format";
import type { SavedItem } from "@/lib/library";

/** Saved page card for a course or a lesson, with an unsave bookmark. */
export function SavedCard({ item, hasAccess }: { item: SavedItem; hasAccess: boolean }) {
  const isCourse = item.kind === "course";
  const locked = isCourse ? !hasAccess : !hasAccess && !item.isFreePreview;

  return (
    <article className="flex h-full flex-col justify-between overflow-hidden rounded-md border border-outline-variant">
      <div>
        <Thumbnail path={item.thumbnailPath} alt="">
          <span className="absolute bottom-2 right-2 rounded-sm bg-on-surface px-gutter-xs py-0.5 font-mono text-mono-sm tabular-nums text-surface">
            {isCourse ? lessonCountLabel(item.lessonCount) : formatClock(item.durationSeconds)}
          </span>
        </Thumbnail>
        <div className="flex items-start justify-between gap-gutter-sm p-gutter-md">
          <div className="min-w-0 flex-1">
            <div className="flex items-start gap-gutter-xs">
              <h2 className="font-title text-title-md text-on-surface">{item.title}</h2>
              {locked && (
                <Icon name="lock" label="Locked" className="shrink-0 text-title-md text-on-surface-variant" />
              )}
            </div>
            <p className="mt-gutter-xs flex flex-wrap items-center gap-x-gutter-sm font-body text-body-sm tabular-nums text-on-surface-variant">
              {isCourse ? (
                <span>
                  {item.topic} • {formatDuration(item.durationSeconds)}
                </span>
              ) : (
                <>
                  <span>
                    Lesson {item.position} • {item.courseTitle}
                  </span>
                  {item.isFreePreview && <Badge tone="success">Free Preview</Badge>}
                </>
              )}
            </p>
          </div>
          {isCourse ? (
            <SaveButton variant="icon" courseId={item.id} title={item.title} initialSaved />
          ) : (
            <SaveButton variant="icon" lessonId={item.id} title={item.title} initialSaved />
          )}
        </div>
      </div>
      <div className="px-gutter-md pb-gutter-md">
        <ButtonLink
          href={
            isCourse
              ? `/courses/${item.slug}`
              : `/courses/${item.courseSlug}/lessons/${item.id}`
          }
          className="w-full !py-gutter-xs"
        >
          {isCourse ? (hasAccess ? "View Course" : "Preview & Unlock") : "Watch Lesson"}
        </ButtonLink>
      </div>
    </article>
  );
}
