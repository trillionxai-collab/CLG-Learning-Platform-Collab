import type { ReactNode } from "react";

/** Class for text inputs, selects and textareas in the admin forms. */
export const fieldClass =
  "w-full rounded border border-outline-variant bg-surface px-gutter-md py-gutter-sm font-body text-body-md text-on-surface outline-none focus:border-primary";
export const labelClass = "font-label text-label-lg text-on-surface";

/** A label above a control. `htmlFor` must match the control's id. */
export function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-gutter-xs">
      <label htmlFor={htmlFor} className={labelClass}>
        {label}
      </label>
      {children}
    </div>
  );
}

export const primaryButton =
  "rounded-full bg-primary px-gutter-lg py-gutter-sm font-label text-label-lg text-on-primary hover:bg-on-primary-container disabled:opacity-50";
export const secondaryButton =
  "rounded-full border border-outline-variant px-gutter-lg py-gutter-sm font-label text-label-lg text-on-surface hover:bg-surface-container disabled:opacity-50";
