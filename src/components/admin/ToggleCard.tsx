import { useId, type ReactNode } from "react";

/** A setting with a title, a line of help and a switch. `children` sit under them, inside the card. */
export function ToggleCard({
  label,
  description,
  checked,
  disabled = false,
  onChange,
  children,
}: {
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  children?: ReactNode;
}) {
  const descriptionId = useId();
  return (
    <div className="flex flex-col gap-gutter-md rounded-md border border-outline-variant bg-surface-container-low p-gutter-md">
      <div className="flex items-center justify-between gap-gutter-md">
        <div className="min-w-0">
          <p className="font-title text-title-sm text-on-surface">{label}</p>
          <p id={descriptionId} className="font-body text-body-sm text-on-surface-variant">
            {description}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-label={label}
          aria-describedby={descriptionId}
          disabled={disabled}
          onClick={() => onChange(!checked)}
          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-state-change ease-state-change disabled:opacity-60 ${
            checked ? "bg-primary" : "bg-surface-container-high"
          }`}
        >
          <span
            className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-[left] duration-state-change ease-state-change ${
              checked ? "left-[22px]" : "left-0.5"
            }`}
          />
        </button>
      </div>
      {children}
    </div>
  );
}
