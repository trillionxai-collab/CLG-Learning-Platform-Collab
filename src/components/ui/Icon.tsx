/**
 * Material Symbols Outlined glyph (font loaded in the root layout). Decorative
 * unless `label` is given, which makes it an image with that accessible name.
 */
export function Icon({
  name,
  label,
  filled = false,
  className = "",
}: {
  name: string;
  label?: string;
  filled?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`material-symbols-outlined ${className}`}
      style={filled ? { fontVariationSettings: "'FILL' 1" } : undefined}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      {name}
    </span>
  );
}
