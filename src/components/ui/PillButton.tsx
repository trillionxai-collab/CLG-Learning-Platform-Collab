import type { ComponentProps, ReactNode } from "react";
import { Icon } from "./Icon";

/** A small grey pill with an icon: Save, Share, Resources. */
export function PillButton({
  icon,
  filled = false,
  className = "",
  children,
  ...props
}: Omit<ComponentProps<"button">, "type"> & { icon: string; filled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      {...props}
      className={`tap inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-surface-container px-3.5 py-2 font-label text-label-lg text-on-surface hover:bg-surface-container-high disabled:opacity-60 ${className}`}
    >
      <Icon name={icon} filled={filled} size={20} />
      {children}
    </button>
  );
}
