"use client";

import { useState, type ReactNode } from "react";
import { SaveButton } from "@/components/course/SaveButton";
import { ShareButton } from "@/components/course/ShareButton";
import { PillButton } from "@/components/ui/PillButton";
import { Sheet } from "@/components/ui/Sheet";
import { formatDuration, lessonsLabel } from "@/lib/format";

type Lesson = { id: string; number: number; title: string; description: string };
type Course = { title: string; description: string; lessonCount: number; durationSeconds: number };

/**
 * Under the video: the lesson's name, its place in the course, and Save,
 * Share and Resources. "...more" and Resources open a panel while the video
 * keeps playing.
 */
export function LessonInfo({
  lesson,
  course,
  saved,
  resources,
}: {
  lesson: Lesson;
  course: Course;
  saved: boolean;
  /** The list of files, drawn by the page. */
  resources: ReactNode;
}) {
  const [panel, setPanel] = useState<"description" | "resources" | null>(null);
  const name = `${lesson.number}. ${lesson.title}`;
  const more = {
    type: "button",
    onClick: () => setPanel("description"),
    "aria-expanded": panel === "description",
  } as const;

  return (
    <div className="flex flex-col gap-3 px-3 pt-3 lg:px-0">
      <div className="lg:flex lg:flex-wrap lg:items-center lg:justify-between lg:gap-x-gutter-md lg:gap-y-2.5">
        <h1 className="text-[18px] font-bold leading-6 text-on-surface lg:w-full lg:text-[20px] lg:leading-7">
          {name}
        </h1>
        <p className="mt-gutter-xs text-body-sm tabular-nums text-on-surface-variant lg:mt-0 lg:text-[14px] lg:leading-5">
          <span className="lg:font-medium lg:text-on-surface">{course.title}</span> · Lesson {lesson.number} of{" "}
          {course.lessonCount}{" "}
          <button {...more} className="tap rounded-sm px-gutter-xs font-bold text-on-surface lg:hidden">
            ...more
          </button>
        </p>
        <div className="-mx-3 mt-3 flex gap-gutter-sm overflow-x-auto px-3 [scrollbar-width:none] lg:mx-0 lg:mt-0 lg:px-0">
          <SaveButton lessonId={lesson.id} initialSaved={saved} />
          <ShareButton title={name} />
          <PillButton
            icon="description"
            aria-expanded={panel === "resources"}
            onClick={() => setPanel(panel === "resources" ? null : "resources")}
          >
            Resources
          </PillButton>
        </div>
      </div>

      <Sheet open={panel === "resources"} title="Resources" onClose={() => setPanel(null)}>
        {resources}
      </Sheet>
      <Sheet open={panel === "description"} title="Description" onClose={() => setPanel(null)}>
        <div className="flex flex-col gap-gutter-lg px-gutter-md pt-gutter-xs text-pretty font-body text-body-md text-on-surface">
          <section className="flex flex-col gap-1.5">
            <h3 className="font-title text-title-md">{name}</h3>
            {lesson.description && <p className="whitespace-pre-line">{lesson.description}</p>}
          </section>
          <section className="flex flex-col gap-1.5">
            <h3 className="font-title text-title-md">About {course.title}</h3>
            {course.description && <p className="whitespace-pre-line">{course.description}</p>}
            <p className="mt-1.5 text-[13px] leading-[18px] tabular-nums text-on-surface-variant">
              {lessonsLabel(course.lessonCount)} · {formatDuration(course.durationSeconds)} · Certificate when you
              finish
            </p>
          </section>
        </div>
      </Sheet>
      {panel !== "description" && (
        <button
          {...more}
          className="tap hidden rounded-md bg-surface-container p-3 text-left font-body text-body-md text-on-surface hover:bg-surface-container-high lg:block"
        >
          {lesson.description && <span className="line-clamp-2">{lesson.description}</span>}
          <span className="font-medium">...more</span>
        </button>
      )}
    </div>
  );
}
