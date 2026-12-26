/**
 * Material Symbols Outlined glyph (font loaded in the root layout). Decorative
 * unless `label` is given, which makes it an image with that accessible name.
 */
export function Icon({
  name,
  label,
  filled = false,
  size,
  className = "",
}: {
  name: string;
  label?: string;
  filled?: boolean;
  /** Pixels; 24 when left out (`globals.css`). */
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={`material-symbols-outlined ${className}`}
      style={{ fontVariationSettings: filled ? "'FILL' 1" : undefined, fontSize: size }}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      {name}
    </span>
  );
}
