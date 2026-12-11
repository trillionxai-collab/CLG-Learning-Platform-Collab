import { describe, expect, it } from "vitest";
import {
  MAX_SOURCE_BYTES,
  OUTPUT,
  drawRect,
  extensionFor,
  isCrop,
  staleThumbnailObjects,
  toPickedImage,
} from "@/lib/image-crop";

const A = "123e4567-e89b-42d3-a456-426614174000";
const p = (n: number) => `${A}/${A.slice(0, -1)}${n}.webp`;

describe("image crop helpers", () => {
  it("isCrop accepts percentages inside the image with a positive size", () => {
    expect(isCrop({ x: 0, y: 12.5, width: 100, height: 75 })).toBe(true);
    expect(isCrop({ x: 0, y: 0, width: 0, height: 10 })).toBe(false);
    expect(isCrop({ x: 0, y: 0, width: 10 })).toBe(false);
    expect(isCrop({ x: NaN, y: 0, width: 10, height: 10 })).toBe(false);
    expect(isCrop({ x: 60, y: 0, width: 50, height: 10 })).toBe(false);
    expect(isCrop({ x: -5, y: 0, width: 50, height: 10 })).toBe(false);
    expect(isCrop(null)).toBe(false);
  });

  it("toPickedImage returns null without a path and drops a bad crop", () => {
    expect(toPickedImage(null, null, null)).toBeNull();
    expect(toPickedImage(p(1), null, { bad: 1 })).toEqual({ path: p(1), sourcePath: null, crop: null });
    const crop = { x: 0, y: 0, width: 100, height: 100 };
    expect(toPickedImage(p(1), p(2), crop)).toEqual({ path: p(1), sourcePath: p(2), crop });
  });

  it("drawRect places the whole source so the crop fills the output", () => {
    expect(drawRect({ x: 0, y: 0, width: 100, height: 100 }, OUTPUT)).toEqual({ dx: 0, dy: 0, dw: 1280, dh: 720 });
    expect(drawRect({ x: 25, y: 0, width: 50, height: 100 }, OUTPUT)).toEqual({ dx: -640, dy: 0, dw: 2560, dh: 720 });
    expect(drawRect({ x: 0, y: 25, width: 100, height: 50 }, OUTPUT)).toEqual({ dx: 0, dy: -360, dw: 1280, dh: 1440 });
  });

  it("extensionFor follows the encoded type", () => {
    expect(extensionFor("image/webp")).toBe("webp");
    expect(extensionFor("image/jpeg")).toBe("jpg");
  });

  it("staleThumbnailObjects lists old objects the new value no longer uses", () => {
    expect(staleThumbnailObjects({ path: p(1), sourcePath: p(2) }, { path: p(3), sourcePath: p(2) })).toEqual([p(1)]);
    expect(staleThumbnailObjects({ path: p(1), sourcePath: p(2) }, { path: p(3), sourcePath: p(4) })).toEqual([p(1), p(2)]);
    // old row without a source, re-cropped: the old output became the source and stays
    expect(staleThumbnailObjects({ path: p(1), sourcePath: null }, { path: p(3), sourcePath: p(1) })).toEqual([]);
    expect(staleThumbnailObjects({ path: null, sourcePath: null }, { path: p(3), sourcePath: p(4) })).toEqual([]);
    expect(staleThumbnailObjects({ path: "../x", sourcePath: null }, { path: p(3), sourcePath: null })).toEqual([]);
    expect(staleThumbnailObjects({ path: p(1), sourcePath: p(1) }, { path: p(3), sourcePath: null })).toEqual([p(1)]);
  });

  it("MAX_SOURCE_BYTES is 20 MB", () => expect(MAX_SOURCE_BYTES).toBe(20 * 1024 * 1024));
});
