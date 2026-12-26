"use client";

import { useState } from "react";
import { BunnyPlayer } from "@/components/course/BunnyPlayer";
import { EndScreen } from "@/components/course/EndScreen";
import { useUnlock } from "@/components/course/UnlockModal";
import { useAutoplay } from "@/components/course/useAutoplay";
import type { RecordProgressResult } from "@/lib/progress-store";
import { endState, type EndLesson } from "@/lib/watch-end";

/** The video of one lesson, and what shows over it once it has ended. */
export function LessonPlayer({
  embedUrl,
  resumeAt,
  lesson,
  durationSeconds,
  lessons,
  courseSlug,
  courseTitle,
  credentialId,
}: {
  embedUrl: string;
  resumeAt: number;
  lesson: EndLesson;
  durationSeconds: number;
  /** All lessons of the course, in order. */
  lessons: EndLesson[];
  courseSlug: string;
  courseTitle: string;
  /** The learner's certificate for this course, if it was already there. */
  credentialId: string | null;
}) {
  const unlock = useUnlock();
  const [autoplay] = useAutoplay();
  // Saving the lesson, for example, draws the page again with a newly signed
  // address. A new address would restart the video, so keep the first one.
  const [video] = useState({ embedUrl, resumeAt });
  const [ended, setEnded] = useState<{ save: RecordProgressResult | null; autoplay: boolean } | null>(null);

  const end = (save: RecordProgressResult | null, withAutoplay: boolean) =>
    endState({
      lessons: lessons.map((l) => (l.id === lesson.id && save?.completed ? { ...l, done: true } : l)),
      currentId: lesson.id,
      autoplay: withAutoplay,
      credentialId: save?.certificateCredentialId ?? credentialId,
    });

  function onEnded(save: RecordProgressResult | null) {
    // The end screen is part of the page, so a fullscreen video would hide it.
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    const next = end(save, autoplay);
    if (next.kind === "locked") unlock.open(`${next.lesson.number}. ${next.lesson.title}`);
    else setEnded({ save, autoplay });
  }

  const state = ended && end(ended.save, ended.autoplay);
  return (
    <>
      <BunnyPlayer
        embedUrl={video.embedUrl}
        lessonId={lesson.id}
        title={`${lesson.number}. ${lesson.title}`}
        durationSeconds={durationSeconds}
        resumeAt={video.resumeAt}
        onPlay={() => setEnded(null)}
        onEnded={onEnded}
      />
      {state && state.kind !== "locked" && (
        <EndScreen
          state={state}
          courseSlug={courseSlug}
          courseTitle={courseTitle}
          lessonCount={lessons.length}
          currentId={lesson.id}
          onClose={() => setEnded(null)}
        />
      )}
    </>
  );
}
