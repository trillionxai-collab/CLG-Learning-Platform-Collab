"use client";

import { useState, useTransition } from "react";
import { toggleSaved } from "@/app/(learner)/actions";
import { Icon } from "@/components/ui/Icon";

type Target = { courseId: string; lessonId?: never } | { lessonId: string; courseId?: never };

/**
 * Save / unsave a course or lesson. `pill` (lesson pages) shows
 * "Save" / "Saved"; `icon` (Discover cards and Saved rows) is a bookmark whose label
 * names the item. The Saved page re-renders after the action, so an unsaved card
 * disappears.
 */
export function SaveButton({
  initialSaved,
  variant = "pill",
  title = "",
  ...target
}: Target & { initialSaved: boolean; variant?: "pill" | "icon"; title?: string }) {
  const [saved, setSaved] = useState(initialSaved);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  function toggle() {
    setFailed(false);
    start(async () => {
      try {
        setSaved((await toggleSaved(target)).saved);
      } catch {
        setFailed(true);
      }
    });
  }

  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={toggle}
        disabled={pending}
        title={failed ? "Try again" : undefined}
        aria-label={saved ? `Remove ${title} from saved` : `Save ${title}`}
        className={`tap flex h-9 w-9 shrink-0 items-center justify-center rounded-full hover:bg-surface-container-high disabled:opacity-60 ${
          failed ? "text-error" : "text-on-surface"
        }`}
      >
        <Icon name="bookmark" filled={saved} />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={pending}
      className="inline-flex items-center gap-gutter-xs rounded-full bg-surface-container px-gutter-md py-gutter-xs font-label text-label-lg text-on-surface hover:bg-surface-container-high disabled:opacity-60"
    >
      <Icon name="bookmark" filled={saved} className={`text-title-md ${saved ? "text-primary" : ""}`} />
      <span aria-live="polite">{failed ? "Try again" : saved ? "Saved" : "Save"}</span>
    </button>
  );
}
