import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { TapLink } from "@/components/ui/TapLink";
import { Thumbnail } from "@/components/ui/Thumbnail";
import type { CourseSummary } from "@/lib/catalog";
import { formatDuration, lessonCountLabel } from "@/lib/format";

/** Discover grid card. A lock marks courses the learner can't open yet. */
export function CourseCard({ course, hasAccess }: { course: CourseSummary; hasAccess: boolean }) {
  return (
    <TapLink
      href={`/courses/${course.slug}`}
      className="group flex flex-col gap-gutter-sm"
    >
      <Thumbnail path={course.thumbnailPath} alt={course.title} className="rounded-md">
        <span className="absolute bottom-2 right-2 rounded-sm bg-on-surface px-gutter-xs py-0.5 font-mono text-mono-sm tabular-nums text-surface">
          {lessonCountLabel(course.lessonCount)}
        </span>
      </Thumbnail>
      <div className="flex items-start justify-between gap-gutter-sm">
        <div className="min-w-0 flex-1">
          <h2 className="font-title text-title-md leading-snug text-on-surface group-hover:text-primary">
            {course.title}
          </h2>
          <p className="mt-gutter-xs font-body text-body-sm tabular-nums text-on-surface-variant">
            {course.topic} • {formatDuration(course.durationSeconds)}
          </p>
        </div>
        {!hasAccess && (
          <Badge>
            <Icon name="lock" className="text-label-md" />
            Locked
          </Badge>
        )}
      </div>
    </TapLink>
  );
}
