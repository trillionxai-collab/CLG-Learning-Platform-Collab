"use client";

import { useState, useTransition } from "react";
import { setLessonReminders } from "@/app/(learner)/actions";

/** "Lesson Reminders" On/Off switch. The new value is saved straight away. */
export function RemindersToggle({ initialOn }: { initialOn: boolean }) {
  const [on, setOn] = useState(initialOn);
  const [, start] = useTransition();

  function toggle() {
    const next = !on;
    setOn(next);
    start(async () => {
      const result = await setLessonReminders(next).catch(() => ({ ok: false as const }));
      if (!result.ok) setOn(!next);
    });
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="Lesson Reminders"
      onClick={toggle}
      className="inline-flex items-center gap-gutter-xs"
    >
      <span className={`font-label text-label-md ${on ? "text-primary" : "text-on-surface-variant"}`}>
        {on ? "On" : "Off"}
      </span>
      <span
        className={`flex h-6 w-10 items-center rounded-full p-0.5 transition-colors ${
          on ? "justify-end bg-primary" : "justify-start bg-surface-container-high"
        }`}
      >
        <span className="h-5 w-5 rounded-full bg-on-primary shadow-sm" />
      </span>
    </button>
  );
}
