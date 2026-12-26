"use client";

import type { ReactNode } from "react";
import { MediaRow } from "@/components/course/MediaRow";
import { useUnlock } from "@/components/course/UnlockModal";
import { Icon } from "@/components/ui/Icon";
import { formatClock } from "@/lib/format";

export type LessonListItem = {
  id: string;
  number: number;
  title: string;
  durationSeconds: number;
  thumbnailPath: string | null;
  state: "current" | "watched" | "open" | "locked";
  /** How much was played, for the line on the picture. */
  percent: number;
};

/** The course's lessons. A locked one opens the unlock pop-up; the server refuses its video anyway. */
export function LessonList({
  courseSlug,
  lessons,
  headerEnd,
}: {
  courseSlug: string;
  lessons: LessonListItem[];
  headerEnd?: ReactNode;
}) {
  const unlock = useUnlock();
  return (
    <section aria-labelledby="lessons-title" className="min-w-0">
      <div className="flex items-center justify-between px-3 pb-gutter-sm lg:px-gutter-sm">
        <h2 id="lessons-title" className="text-[18px] font-bold leading-6 text-on-surface">
          Lessons
        </h2>
        {headerEnd}
      </div>
      <ol aria-label="Lessons">
        {lessons.map((lesson) => {
          const name = `${lesson.number}. ${lesson.title}`;
          return (
            <li key={lesson.id}>
              <MediaRow
                href={`/courses/${courseSlug}/lessons/${lesson.id}`}
                title={name}
                meta={
                  lesson.state === "current" ? (
                    "Playing now"
                  ) : lesson.state === "watched" ? (
                    "Watched"
                  ) : lesson.state === "locked" ? (
                    <span className="flex items-center gap-gutter-xs">
                      <Icon name="lock" size={14} />
                      Locked
                    </span>
                  ) : undefined
                }
                thumbnailPath={lesson.thumbnailPath}
                badge={lesson.durationSeconds > 0 ? formatClock(lesson.durationSeconds) : undefined}
                percent={lesson.percent}
                active={lesson.state === "current"}
                onClick={
                  lesson.state === "locked"
                    ? (event) => {
                        event.preventDefault();
                        unlock.open(name);
                      }
                    : undefined
                }
              />
            </li>
          );
        })}
      </ol>
    </section>
  );
}
