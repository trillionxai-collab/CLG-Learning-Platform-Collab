"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import type { EndState } from "@/lib/watch-end";

const COUNTDOWN_SECONDS = 5;

const button = "tap inline-flex min-w-[110px] items-center justify-center rounded-full px-gutter-md py-gutter-sm font-label text-label-lg lg:min-w-[130px]";

/** Over the video once it has ended: the next lesson, what is left, or the certificate. */
export function EndScreen({
  state,
  courseSlug,
  courseTitle,
  lessonCount,
  currentId,
  onClose,
}: {
  state: Exclude<EndState, { kind: "locked" }>;
  courseSlug: string;
  courseTitle: string;
  lessonCount: number;
  currentId: string;
  /** Back to the video, where Bunny's own replay button is. */
  onClose: () => void;
}) {
  const lessonHref = (id: string) => `/courses/${courseSlug}/lessons/${id}`;

  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 overflow-y-auto bg-on-surface p-3 text-center text-surface lg:gap-gutter-sm">
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="tap absolute right-1 top-1 flex h-10 w-10 items-center justify-center rounded-full hover:bg-surface/15"
      >
        <Icon name="close" />
      </button>

      {state.kind === "next" && (
        <UpNext
          href={lessonHref(state.lesson.id)}
          title={`${state.lesson.number}. ${state.lesson.title}`}
          countdown={state.countdown}
          onCancel={onClose}
        />
      )}
      {state.kind === "left" && (
        <>
          <div role="status" className="px-gutter-xl">
            <p className="text-[16px] font-medium leading-[22px] lg:text-[20px] lg:leading-7">
              {state.count} {state.count === 1 ? "lesson" : "lessons"} left to get your certificate
            </p>
            <p className="mt-gutter-xs text-body-sm text-surface/80 lg:text-[14px]">
              Part of {state.first.id === currentId ? "this lesson" : `lesson ${state.first.number}`} is not watched
              yet. Skipped parts don&apos;t count.
            </p>
          </div>
          <div className="mt-2.5 flex">
            {state.first.id === currentId ? (
              // This same lesson: a full load, so the player starts again.
              <a href={`${lessonHref(currentId)}?part=missing`} className={`${button} bg-primary text-on-primary`}>
                Watch the missing part
              </a>
            ) : (
              <ButtonLink href={`${lessonHref(state.first.id)}?part=missing`}>
                Watch lesson {state.first.number}
              </ButtonLink>
            )}
          </div>
        </>
      )}
      {state.kind === "complete" && (
        <>
          <Icon name="workspace_premium" filled />
          <div role="status">
            <p className="text-[18px] font-medium leading-6 lg:text-[20px] lg:leading-7">Course complete</p>
            <p className="mt-gutter-xs text-body-sm text-surface/80 lg:text-[14px]">
              You finished all {lessonCount} {lessonCount === 1 ? "lesson" : "lessons"} of {courseTitle}
            </p>
          </div>
          <div className="mt-2.5 flex">
            {state.credentialId ? (
              <ButtonLink href={`/certificates/${state.credentialId}`}>Get certificate</ButtonLink>
            ) : (
              <ButtonLink href="/my-courses">My Courses</ButtonLink>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function UpNext({
  href,
  title,
  countdown,
  onCancel,
}: {
  href: string;
  title: string;
  countdown: boolean;
  onCancel: () => void;
}) {
  const router = useRouter();
  const [seconds, setSeconds] = useState(COUNTDOWN_SECONDS);
  const [leaving, startLeaving] = useTransition();
  const left = useRef(false);

  // The countdown and a tap can come together: only the first one counts.
  function go() {
    if (left.current) return;
    left.current = true;
    startLeaving(() => router.push(href));
  }
  const tick = useEffectEvent(() => {
    if (seconds > 1) setSeconds(seconds - 1);
    else go();
  });
  useEffect(() => {
    router.prefetch(href);
    if (!countdown) return;
    const timer = setInterval(() => tick(), 1000);
    return () => clearInterval(timer);
  }, [router, href, countdown]);

  return (
    <>
      {/* Read out once: the seconds are only for the eye. */}
      <p aria-hidden className="text-body-sm tabular-nums text-surface/80 lg:text-[14px]">
        {countdown ? `Up next in ${seconds}` : "Up next"}
      </p>
      <p role="status" className="line-clamp-2 px-gutter-xl text-[16px] font-medium leading-[22px] lg:text-[20px] lg:leading-7">
        <span className="sr-only">Up next: </span>
        {title}
      </p>
      <div className="mt-2.5 flex gap-gutter-sm">
        {countdown && (
          <button type="button" onClick={onCancel} className={`${button} bg-surface/15 hover:bg-surface/25`}>
            Cancel
          </button>
        )}
        <button
          type="button"
          onClick={go}
          aria-busy={leaving}
          className={`${button} bg-primary text-on-primary hover:bg-on-primary-container ${leaving ? "opacity-70" : ""}`}
        >
          Play now
        </button>
      </div>
    </>
  );
}
