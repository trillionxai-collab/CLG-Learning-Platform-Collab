"use client";

import { useAutoplay } from "./useAutoplay";

/** Above the lesson list: whether the next lesson starts by itself. */
export function AutoplaySwitch() {
  const [on, set] = useAutoplay();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => set(!on)}
      className="tap flex items-center gap-gutter-sm rounded-full px-gutter-xs py-gutter-xs text-[13px] leading-5 text-on-surface-variant"
    >
      Autoplay
      <span
        className={`flex h-5 w-9 rounded-full p-0.5 transition-colors duration-state-change ${
          on ? "bg-primary" : "bg-outline"
        }`}
      >
        <span
          className={`h-4 w-4 rounded-full bg-surface transition-transform duration-state-change ${
            on ? "translate-x-4" : ""
          }`}
        />
      </span>
    </button>
  );
}
