/**
 * Small pure helpers for admin content: slugs, storage paths and labels.
 * No server-only imports, so client components and unit tests can use them.
 */

const MAX_SLUG_LENGTH = 60;

/** URL slug from a title: "Café Calm!" -> "cafe-calm". Never empty. */
export function slugify(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, "");
  return slug || "course";
}

/** `base`, or `base-2`, `base-3` ... the first one not in `taken`. */
export function nextFreeSlug(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const candidate = `${base}-${n}`;
    if (!used.has(candidate)) return candidate;
  }
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const OBJECT_PATH = new RegExp(`^(standalone|${UUID})/${UUID}\\.[a-z0-9]{1,8}$`, "i");

/** `{courseId or 'standalone'}/{uuid}.{ext}`; the extension comes from the file name. */
export function objectPath(folder: string, fileName: string, uuid: string): string {
  const ext = /\.([a-z0-9]{1,8})$/i.exec(fileName)?.[1]?.toLowerCase() ?? "bin";
  return `${folder}/${uuid}.${ext}`;
}

/** True for a path made by `objectPath` (no `..`, no other folders). */
export const isResourcePath = (path: string): boolean => OBJECT_PATH.test(path);
export const isThumbnailPath = isResourcePath;

/**
 * True when `file` matches a file input's `accept` list: an exact MIME type,
 * a wildcard like `video/*`, or an extension like `.pdf` (case ignored).
 * Dropped files skip the browser's own `accept` filter, so the drop zone asks.
 */
export function acceptsFile(accept: string, file: { name: string; type: string }): boolean {
  const tokens = accept
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (tokens.length === 0) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return tokens.some((t) =>
    t.startsWith(".") ? name.endsWith(t) : t.endsWith("/*") ? type.startsWith(t.slice(0, -1)) : type === t,
  );
}

const ATTACHMENT_LABELS: Record<string, string> = {
  pdf: "PDF guide",
  poster: "PDF poster",
  worksheet: "PDF worksheet",
  audio: "audio guide",
};
const ATTACHMENT_ORDER = ["pdf", "poster", "worksheet", "audio"];

/** "Includes 2 PDF worksheets, 1 audio guide", or "No attachments yet". */
export function attachmentsLine(types: string[]): string {
  if (types.length === 0) return "No attachments yet";
  const parts = ATTACHMENT_ORDER.flatMap((type) => {
    const count = types.filter((t) => t === type).length;
    return count > 0 ? [`${count} ${ATTACHMENT_LABELS[type]}${count === 1 ? "" : "s"}`] : [];
  });
  return `Includes ${parts.join(", ")}`;
}

/** A clock with two-digit minutes: 200 -> "03:20". */
export function formatClockPadded(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(whole / 60)).padStart(2, "0")}:${String(whole % 60).padStart(2, "0")}`;
}

/** "Enabled • Level 1 (03:20)" or "Disabled". */
export function freePreviewLabel(preview: { title: string; durationSeconds: number } | null): string {
  return preview ? `Enabled • ${preview.title} (${formatClockPadded(preview.durationSeconds)})` : "Disabled";
}

/** "6 video levels" / "1 video level". */
export function videoLevelsLabel(count: number): string {
  return `${count} video ${count === 1 ? "level" : "levels"}`;
}

/**
 * Where Bunny is with a lesson's video. Only asked for lessons with no stored
 * length (a published lesson always has one): `missing` means no file has
 * reached Bunny, `unknown` that Bunny could not be asked.
 */
export type VideoState =
  | { state: "ready"; length: number }
  | { state: "processing"; percent: number }
  | { state: "failed" }
  | { state: "missing" }
  | { state: "unknown" };

/** The length to show for an admin video row, or null while there is none. */
export function videoLength(durationSeconds: number, video: VideoState | null): number | null {
  if (durationSeconds > 0) return durationSeconds;
  return video?.state === "ready" ? video.length : null;
}

/** A note for a video that is not ready yet ("Processing 45%"), or null when it is ready. */
export function videoStateNote(durationSeconds: number, video: VideoState | null): string | null {
  if (durationSeconds > 0 || !video) return null;
  switch (video.state) {
    case "ready":
      return null;
    case "processing":
      return `Processing ${video.percent}%`;
    case "failed":
      return "Processing failed: replace the video";
    case "missing":
      return "No video file yet";
    case "unknown":
      return "Could not check the video";
  }
}
