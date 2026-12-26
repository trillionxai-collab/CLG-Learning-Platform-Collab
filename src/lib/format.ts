/** Total length as "Xh Ym", or "Ym" under an hour. Rounds to the nearest minute. */
export function formatDuration(seconds: number): string {
  const totalMinutes = Math.round(Math.max(0, seconds) / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

/** Time really spent watching, rounded down: 45 -> "45 sec", 720 -> "12m", 3900 -> "1h 5m". */
export function formatWatchTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  if (whole < 60) return `${whole} sec`;
  const minutes = Math.floor(whole / 60);
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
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

/** "1 lesson" / "4 lessons", for the learner pages. */
export function lessonsLabel(count: number): string {
  return `${count} ${count === 1 ? "lesson" : "lessons"}`;
}

/** File size for resource rows, e.g. 2516582 -> "2.4 MB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 ? Math.round(value) : Number(value.toFixed(1))} ${units[unit]}`;
}

/** Total play time for the profile "Learned" stat: "0.5h" under 10 hours, "12h" above. */
export function formatLearned(seconds: number): string {
  const hours = Math.max(0, seconds) / 3600;
  return hours < 10 ? `${Math.round(hours * 10) / 10}h` : `${Math.round(hours)}h`;
}

const INDIA = "Asia/Kolkata";

/** "Nov 27, 2026", in Indian time. */
export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: INDIA,
  }).format(new Date(iso));
}

/** "Nov 2026", in Indian time. */
export function formatMonthYear(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: INDIA }).format(
    new Date(iso),
  );
}

/** "UPI", "Card", "Net Banking"; other Razorpay methods are capitalised. Null when unknown. */
export function formatPaymentMethod(method: string | null): string | null {
  if (!method) return null;
  const known: Record<string, string> = { upi: "UPI", card: "Card", netbanking: "Net Banking" };
  return known[method] ?? method.charAt(0).toUpperCase() + method.slice(1);
}

/**
 * Purchase history subtitle. The method is null when the browser confirmed
 * the payment before the webhook, and the receipt is null on rows created
 * outside checkout, so each part is left out when missing.
 */
export function purchaseLine(purchase: {
  date: string;
  method: string | null;
  receiptNo: string | null;
}): string {
  return [
    "Single platform fee",
    formatDate(purchase.date),
    formatPaymentMethod(purchase.method),
    purchase.receiptNo,
  ]
    .filter(Boolean)
    .join(" • ");
}

/** "just now", "14 mins ago", "3 hours ago", "Yesterday", then the date. */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const seconds = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "min" : "mins"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "Yesterday" : formatDate(iso);
}
