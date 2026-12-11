/**
 * Pure helpers for cropped images (course and lesson thumbnails, resource
 * covers). Every image is stored twice in the public `thumbnails` bucket: the
 * shrunk original (the source) and the 16:9 crop learners see (the output).
 * No browser or server imports, so client code, actions and tests share it.
 */
import { isThumbnailPath } from "@/lib/content-utils";

/** A crop in percent of the source image (react-easy-crop's `croppedArea`). */
export type Crop = { x: number; y: number; width: number; height: number };

/** A stored image: the output path, the source it was cropped from, and the crop. */
export type PickedImage = { path: string; sourcePath: string | null; crop: Crop | null };

/**
 * An image cropped in the browser but not uploaded yet. `source` is the new
 * original when a file was picked; it is null after "Adjust crop" on a stored
 * image, and then `sourcePath` names the stored source.
 */
export type PendingImage = { output: Blob; source: Blob | null; sourcePath: string | null; crop: Crop };

export const OUTPUT = { width: 1280, height: 720 };
export const ASPECT = 16 / 9;
export const MAX_SOURCE_BYTES = 20 * 1024 * 1024;
export const SOURCE_MAX_EDGE = 2560;

/** Slack for rounding in the crop percentages. */
const SLACK = 0.5;

export function isCrop(value: unknown): value is Crop {
  if (typeof value !== "object" || value === null) return false;
  const { x, y, width, height } = value as Record<string, unknown>;
  const nums = [x, y, width, height];
  if (!nums.every((n) => typeof n === "number" && Number.isFinite(n))) return false;
  const [cx, cy, cw, ch] = nums as number[];
  return (
    cw > 0 &&
    ch > 0 &&
    cx >= -SLACK &&
    cy >= -SLACK &&
    cx + cw <= 100 + SLACK &&
    cy + ch <= 100 + SLACK
  );
}

/** A stored image from its three columns, or null when there is no output path. */
export function toPickedImage(path: string | null, sourcePath: string | null, crop: unknown): PickedImage | null {
  if (!path) return null;
  return { path, sourcePath, crop: isCrop(crop) ? crop : null };
}

const noNegativeZero = (n: number) => (n === 0 ? 0 : n);

/** Where to draw the whole source so that `crop` exactly fills an `out`-sized canvas. */
export function drawRect(crop: Crop, out: { width: number; height: number }) {
  const dw = (out.width * 100) / crop.width;
  const dh = (out.height * 100) / crop.height;
  return {
    dx: noNegativeZero((-crop.x / 100) * dw),
    dy: noNegativeZero((-crop.y / 100) * dh),
    dw,
    dh,
  };
}

/** File extension for an encoded image blob. */
export function extensionFor(mimeType: string): "webp" | "jpg" {
  return mimeType === "image/webp" ? "webp" : "jpg";
}

/**
 * Objects of the old value that the new value no longer uses, in
 * `[path, sourcePath]` order, without duplicates. Only paths in the
 * `{folder}/{uuid}.{ext}` shape are returned, so nothing else is ever deleted.
 */
export function staleThumbnailObjects(
  old: { path: string | null; sourcePath: string | null },
  next: { path: string; sourcePath: string | null },
): string[] {
  const keep = new Set([next.path, next.sourcePath]);
  const stale = [old.path, old.sourcePath].filter(
    (p): p is string => !!p && isThumbnailPath(p) && !keep.has(p),
  );
  return [...new Set(stale)];
}
