import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { TapLink } from "@/components/ui/TapLink";
import { Thumbnail } from "@/components/ui/Thumbnail";
import type { MyCourse } from "@/lib/library";

/** My Courses card: progress bar over the thumbnail and one action button. */
export function MyCourseCard({ course, hasAccess }: { course: MyCourse; hasAccess: boolean }) {
  const done = course.percent === 100;
  const action = done
    ? course.credentialId
      ? { href: `/certificates/${course.credentialId}`, label: "View Certificate" }
      : { href: `/courses/${course.slug}`, label: "View Course" }
    : {
        href: `/courses/${course.slug}/lessons/${course.nextLessonId}`,
        label: `Continue Lesson ${course.nextLessonNumber}`,
      };

  return (
    <article className="flex h-full flex-col justify-between overflow-hidden rounded-md border border-outline-variant">
      <div>
        <TapLink href={`/courses/${course.slug}`} tabIndex={-1} aria-hidden>
          <Thumbnail path={course.thumbnailPath} alt="">
            <div className="absolute inset-x-0 bottom-0 h-1.5 bg-surface-container-high">
              <div
                className={`h-full ${done ? "bg-success" : "bg-primary"}`}
                style={{ width: `${course.percent}%` }}
              />
            </div>
          </Thumbnail>
        </TapLink>
        <div className="flex flex-col gap-gutter-xs p-gutter-md">
          <div className="flex items-start justify-between gap-gutter-sm">
            <h2 className="font-title text-title-md text-on-surface">{course.title}</h2>
            {done ? (
              <Badge tone="success">Completed</Badge>
            ) : (
              !hasAccess && (
                <Icon name="lock" label="Locked" className="shrink-0 text-title-md text-on-surface-variant" />
              )
            )}
          </div>
          <p className="font-body text-body-sm tabular-nums text-on-surface-variant">
            {course.completed} of {course.total} lessons completed • {course.percent}%
          </p>
        </div>
      </div>
      <div className="px-gutter-md pb-gutter-md">
        <ButtonLink href={action.href} className="w-full !py-gutter-xs">
          {action.label}
        </ButtonLink>
      </div>
    </article>
  );
}
