"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { setFreePreview } from "@/app/admin/actions";
import { fieldClass, labelClass } from "@/components/admin/Field";
import type { AdminLesson } from "@/lib/admin-content";
import { formatClockPadded } from "@/lib/content-utils";

/**
 * AD2d's free preview card: one switch and the video it applies to. Turning
 * it off saves at once; turning it on waits until a video is chosen. The
 * parent remounts it (key) when the saved preview changes.
 */
export function FreePreviewCard({
  courseId,
  lessons,
  previewId,
}: {
  courseId: string;
  lessons: AdminLesson[];
  previewId: string | null;
}) {
  const router = useRouter();
  const selectId = useId();
  const [on, setOn] = useState(previewId !== null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  function save(lessonId: string | null) {
    setError("");
    startTransition(async () => {
      try {
        const result = await setFreePreview({ courseId, lessonId });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        router.refresh();
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  }

  function toggle() {
    if (on) {
      setOn(false);
      if (previewId) save(null);
    } else {
      setOn(true);
    }
  }

  const subtext = previewId
    ? "Enabled • Non-enrolled learners can preview"
    : on
      ? "Choose the video to show"
      : "Disabled • Only Platform Pass learners can watch";

  return (
    <section aria-label="Free preview" className="flex flex-col gap-gutter-md rounded-md border border-outline-variant p-gutter-md">
      <div className="flex items-center justify-between gap-gutter-md">
        <div className="min-w-0">
          <p className="font-title text-title-sm text-on-surface">Optional Free Preview Video</p>
          <p className="font-body text-body-sm text-on-surface-variant">{subtext}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Optional Free Preview Video"
          disabled={pending || lessons.length === 0}
          onClick={toggle}
          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-state-change ease-state-change disabled:opacity-60 ${
            on ? "bg-primary" : "bg-surface-container-high"
          }`}
        >
          <span
            className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-[left] duration-state-change ease-state-change ${
              on ? "left-[22px]" : "left-0.5"
            }`}
          />
        </button>
      </div>
      {on && (
        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor={selectId} className={labelClass}>
            Selected Preview Video
          </label>
          <select
            id={selectId}
            value={previewId ?? ""}
            disabled={pending}
            onChange={(event) => save(event.target.value)}
            className={fieldClass}
          >
            {!previewId && (
              <option value="" disabled>
                Choose a video
              </option>
            )}
            {lessons.map((lesson, index) => (
              <option key={lesson.id} value={lesson.id}>
                {`${index + 1}. ${lesson.title} (${formatClockPadded(lesson.durationSeconds)})${lesson.status === "draft" ? " • Draft" : ""}`}
              </option>
            ))}
          </select>
        </div>
      )}
      {error && (
        <p role="alert" className="font-body text-body-sm text-error">
          {error}
        </p>
      )}
    </section>
  );
}
