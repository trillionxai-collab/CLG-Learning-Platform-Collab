"use client";

import { useId, useRef } from "react";
import { labelClass } from "@/components/admin/Field";

/** A row of pill radios (Stitch's type chips). The arrow keys move the selection. */
export function ChipGroup<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const labelId = useId();
  const chips = useRef<(HTMLButtonElement | null)[]>([]);

  function move(event: React.KeyboardEvent, index: number) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (index + step + options.length) % options.length;
    onChange(options[next].value);
    chips.current[next]?.focus();
  }

  return (
    <div className="flex flex-col gap-gutter-xs">
      <span id={labelId} className={labelClass}>
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={labelId} className="flex flex-wrap gap-gutter-sm">
        {options.map((option, index) => {
          const selected = option.value === value;
          return (
            <button
              key={option.value}
              ref={(el) => {
                chips.current[index] = el;
              }}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(option.value)}
              onKeyDown={(event) => move(event, index)}
              className={`rounded-full px-gutter-md py-gutter-xs font-label text-label-lg transition-colors ${
                selected ? "bg-on-surface text-surface" : "bg-surface-container text-on-surface hover:bg-surface-container-high"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
