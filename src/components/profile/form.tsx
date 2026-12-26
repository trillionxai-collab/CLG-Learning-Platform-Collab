import { useId, type ComponentProps, type ReactNode } from "react";
import { formatIndianMobile } from "@/lib/phone";

/**
 * The parts the account forms share. A learner sees them on a page of their
 * own; an admin sees the same forms in a pop-up, which is smaller
 * (`in-[dialog]`). 16px text keeps an iPhone from zooming in on a tap.
 */

const inputClass =
  "w-full rounded border border-outline bg-surface px-3 py-2.5 text-[16px] leading-6 text-on-surface focus:border-primary focus:outline-none in-[dialog]:rounded-sm in-[dialog]:px-gutter-md in-[dialog]:py-gutter-xs in-[dialog]:text-body-md";

/** The form and its steps. */
export const formClass = "flex flex-col gap-[18px] in-[dialog]:gap-gutter-md";

/** `tag` sits beside the label but is not part of the field's name. */
export function Field({
  label,
  hint,
  tag,
  className = "",
  ...input
}: ComponentProps<"input"> & { label: string; hint?: string; tag?: ReactNode }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5 in-[dialog]:gap-gutter-xs">
      <div className="flex items-center gap-gutter-sm">
        <label
          htmlFor={id}
          className="font-label text-[13px] font-medium leading-[18px] text-on-surface in-[dialog]:text-label-md"
        >
          {label}
        </label>
        {tag}
      </div>
      <input
        {...input}
        id={id}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className={`${inputClass} ${className}`}
      />
      {hint && (
        <p id={`${id}-hint`} className="font-body text-body-sm text-on-surface-variant">
          {hint}
        </p>
      )}
    </div>
  );
}

/** A code of `digits` numbers, sent by email or WhatsApp. */
export function CodeField({
  label,
  digits,
  value,
  onChange,
}: {
  label: string;
  digits: number;
  value: string;
  onChange: (code: string) => void;
}) {
  return (
    <Field
      label={label}
      type="text"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern={`[0-9]{${digits}}`}
      maxLength={digits}
      required
      value={value}
      onChange={(event) => onChange(event.target.value.replace(/\D/g, ""))}
      className="font-mono tracking-widest"
    />
  );
}

/** The 4-digit code sent on WhatsApp to `to` (E.164). */
export function WhatsAppCodeField({ to, ...field }: { to: string; value: string; onChange: (code: string) => void }) {
  return <CodeField {...field} label={`Code sent on WhatsApp to ${formatIndianMobile(to)}`} digits={4} />;
}

export function FormError({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <p role="alert" className="font-body text-body-sm text-error">
      {children}
    </p>
  );
}

/** Said on the page once everything went through. */
export function FormDone({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="rounded bg-success-container px-3 py-2.5 font-body text-body-md text-on-success-container">
      {children}
    </p>
  );
}

/** Submit, and a way back. Full width under each other on a page, side by side in a pop-up. */
export function FormButtons({
  submit,
  disabled = false,
  back,
}: {
  submit: string;
  disabled?: boolean;
  back?: { label: string; onClick: () => void };
}) {
  const button =
    "tap rounded-full px-gutter-md py-[11px] font-label text-label-lg in-[dialog]:py-gutter-xs disabled:opacity-60";
  return (
    <div className="flex flex-col gap-gutter-sm in-[dialog]:flex-row-reverse in-[dialog]:pt-gutter-xs">
      <button
        type="submit"
        disabled={disabled}
        className={`${button} bg-primary text-on-primary hover:bg-on-primary-container`}
      >
        {submit}
      </button>
      {back && (
        <button
          type="button"
          onClick={back.onClick}
          className={`${button} bg-surface-container text-on-surface hover:bg-surface-container-high`}
        >
          {back.label}
        </button>
      )}
    </div>
  );
}
