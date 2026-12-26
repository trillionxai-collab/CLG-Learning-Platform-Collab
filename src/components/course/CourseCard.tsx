import { useId } from "react";
import { PictureBadge } from "@/components/course/MediaRow";
import { SaveButton } from "@/components/course/SaveButton";
import { ProgressLine } from "@/components/ui/ProgressLine";
import { TapLink } from "@/components/ui/TapLink";
import { Thumbnail } from "@/components/ui/Thumbnail";
import type { DiscoverCourse } from "@/lib/catalog";
import { courseHref } from "@/lib/course-entry";
import { formatDuration, lessonsLabel } from "@/lib/format";

/** Under a course's name: what a tap does if it is being watched, its topic and its length. */
export function courseMeta(course: DiscoverCourse): string {
  return [
    course.resume && course.entry && `Continue lesson ${course.entry.number}`,
    course.topic,
    formatDuration(course.durationSeconds),
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * A course on Discover. A tap anywhere opens its video; only the bookmark is
 * its own button. The picture runs edge to edge on phones.
 */
export function CourseCard({ course }: { course: DiscoverCourse }) {
  const id = useId();
  return (
    <article className="relative">
      <Thumbnail path={course.thumbnailPath} alt="" className="md:rounded-md">
        <PictureBadge>{lessonsLabel(course.lessonCount)}</PictureBadge>
        {course.resume && <ProgressLine percent={course.resume.percent} />}
      </Thumbnail>
      <div className="flex items-start gap-3 px-3 pb-gutter-lg pt-3 md:px-gutter-xs md:pb-0">
        <div className="min-w-0 flex-1">
          <h2 id={`${id}-title`} className="font-title text-title-md text-on-surface">
            {course.title}
          </h2>
          <p
            id={`${id}-meta`}
            className="text-body-sm tabular-nums text-on-surface-variant md:text-[14px] md:leading-5"
          >
            {courseMeta(course)}
          </p>
        </div>
        {/* Above the link that covers the card. */}
        <div className="relative z-10 -mr-1.5 -mt-1.5 shrink-0">
          <SaveButton variant="icon" courseId={course.id} title={course.title} initialSaved={course.saved} />
        </div>
      </div>
      <TapLink
        href={courseHref(course)}
        aria-labelledby={`${id}-title ${id}-meta`}
        className="absolute inset-0 md:rounded-md"
      />
    </article>
  );
}
