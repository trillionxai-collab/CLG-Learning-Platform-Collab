"use client";

import { useState, useTransition } from "react";
import { toggleSaved } from "@/app/(learner)/actions";
import { Icon } from "@/components/ui/Icon";
import { PillButton } from "@/components/ui/PillButton";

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
    <PillButton icon="bookmark" filled={saved} onClick={toggle} disabled={pending}>
      <span aria-live="polite">{failed ? "Try again" : saved ? "Saved" : "Save"}</span>
    </PillButton>
  );
}
