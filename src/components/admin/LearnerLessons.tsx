import { Icon } from "@/components/ui/Icon";
import type { UserCourseProgress, UserLessonProgress } from "@/lib/admin-users";
import { formatClock, formatWatchTime, timeAgo } from "@/lib/format";

/** "12m spent • 10:00 video • Yesterday"; a length that is not known yet is left out. */
function details(lesson: UserLessonProgress): string {
  return [
    `${formatWatchTime(lesson.secondsWatched)} spent`,
    lesson.durationSeconds > 0 && `${formatClock(lesson.durationSeconds)} video`,
    lesson.lastWatchedAt && timeAgo(lesson.lastWatchedAt),
  ]
    .filter(Boolean)
    .join(" • ");
}

/** A course's published videos on the admin's learner page: how much of each was watched, and for how long. */
export function LearnerLessons({ course }: { course: UserCourseProgress }) {
  return (
    <ol aria-label={`Videos in ${course.title}`} className="flex flex-col gap-gutter-md border-t border-outline-variant pt-gutter-md">
      {course.lessons.map((lesson) => (
        <li key={lesson.lessonId} className="flex items-start gap-gutter-sm">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center font-label text-label-md tabular-nums text-on-surface-variant">
            {lesson.completed ? (
              <Icon name="check_circle" label="Finished" className="text-title-md text-primary" />
            ) : (
              lesson.number
            )}
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-gutter-xs">
            <div className="flex items-baseline justify-between gap-gutter-md">
              <p className="min-w-0 break-words font-body text-body-md text-on-surface">{lesson.title}</p>
              {lesson.lastWatchedAt && lesson.percent !== null && (
                <span className="shrink-0 font-label text-label-md tabular-nums text-on-surface">{lesson.percent}%</span>
              )}
            </div>
            {lesson.lastWatchedAt ? (
              <>
                {lesson.percent !== null && (
                  <div className="h-1 overflow-hidden rounded-full bg-surface-container-high">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${lesson.percent}%` }} />
                  </div>
                )}
                <p className="font-body text-body-sm tabular-nums text-on-surface-variant">{details(lesson)}</p>
              </>
            ) : (
              <p className="font-body text-body-sm text-on-surface-variant">Not started</p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
