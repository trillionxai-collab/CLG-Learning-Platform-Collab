/** How much was watched, as a line along the bottom edge of a picture. */
export function ProgressLine({ percent }: { percent: number }) {
  return (
    <div
      role="progressbar"
      aria-label="Watched"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      className="absolute inset-x-0 bottom-0 h-[3px] bg-surface/60 md:h-1"
    >
      <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
    </div>
  );
}
