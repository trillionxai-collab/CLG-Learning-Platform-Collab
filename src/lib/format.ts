/** Total length as "Xh Ym", or "Ym" under an hour. Rounds to the nearest minute. */
export function formatDuration(seconds: number): string {
  const totalMinutes = Math.round(Math.max(0, seconds) / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

/** A single video's length as a clock, e.g. 312 -> "5:12". */
export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(whole / 60);
  const secs = String(whole % 60).padStart(2, "0");
  return `${minutes}:${secs}`;
}

/** "1 Lesson" / "4 Lessons". */
export function lessonCountLabel(count: number): string {
  return `${count} ${count === 1 ? "Lesson" : "Lessons"}`;
}
