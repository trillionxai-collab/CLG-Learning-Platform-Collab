import { describe, expect, it } from "vitest";
import {
  acceptsFile,
  attachmentsLine,
  isResourcePath,
  isThumbnailPath,
  nextFreeSlug,
  objectPath,
  slugify,
  videoLength,
  videoStateNote,
} from "@/lib/content-utils";

describe("slugify", () => {
  it("lower-cases, drops accents and joins words with dashes", () => {
    expect(slugify("The Human Reconnection Journey")).toBe("the-human-reconnection-journey");
    expect(slugify("  Café — Calm & Clarity!  ")).toBe("cafe-calm-clarity");
  });
  it("falls back to 'course' when nothing usable is left", () => {
    expect(slugify("!!!")).toBe("course");
    expect(slugify("")).toBe("course");
  });
  it("caps the length without leaving a trailing dash", () => {
    const slug = slugify(`${"a".repeat(59)} bbbb`);
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug.endsWith("-")).toBe(false);
  });
});

describe("nextFreeSlug", () => {
  it("returns the base when it is free", () => {
    expect(nextFreeSlug("test-course", [])).toBe("test-course");
    expect(nextFreeSlug("test-course", ["other"])).toBe("test-course");
  });
  it("adds -2, -3 ... until free", () => {
    expect(nextFreeSlug("test-course", ["test-course"])).toBe("test-course-2");
    expect(nextFreeSlug("test-course", ["test-course", "test-course-2", "test-course-3"])).toBe("test-course-4");
  });
});

describe("object paths", () => {
  const uuid = "123e4567-e89b-12d3-a456-426614174000";
  it("builds {folder}/{uuid}.{ext} from the file name", () => {
    expect(objectPath("standalone", "Worksheet.PDF", uuid)).toBe(`standalone/${uuid}.pdf`);
    expect(objectPath(uuid, "noextension", uuid)).toBe(`${uuid}/${uuid}.bin`);
  });
  it("accepts only paths of that shape", () => {
    expect(isResourcePath(`standalone/${uuid}.pdf`)).toBe(true);
    expect(isResourcePath(`${uuid}/${uuid}.mp3`)).toBe(true);
    expect(isThumbnailPath(`standalone/${uuid}.webp`)).toBe(true);
    expect(isResourcePath("../secret.pdf")).toBe(false);
    expect(isResourcePath(`other/${uuid}.pdf`)).toBe(false);
    expect(isResourcePath(`standalone/${uuid}.pdf/../x`)).toBe(false);
    expect(isResourcePath(`standalone/${uuid}`)).toBe(false);
  });
});

describe("attachmentsLine", () => {
  it("says so when there are none", () => {
    expect(attachmentsLine([])).toBe("No attachments yet");
  });
  it("counts by type, singular and plural", () => {
    expect(attachmentsLine(["worksheet", "worksheet"])).toBe("Includes 2 PDF worksheets");
    expect(attachmentsLine(["audio"])).toBe("Includes 1 audio guide");
    expect(attachmentsLine(["poster", "pdf", "pdf"])).toBe("Includes 2 PDF guides, 1 PDF poster");
  });
});

describe("acceptsFile", () => {
  const file = (name: string, type: string) => new File(["x"], name, { type });
  const RESOURCES = "application/pdf,image/png,image/jpeg,audio/mpeg,.pdf,.png,.jpg,.jpeg,.mp3";

  it("takes a file whose MIME type or extension is listed", () => {
    expect(acceptsFile(RESOURCES, file("guide.pdf", "application/pdf"))).toBe(true);
    expect(acceptsFile(RESOURCES, file("Song.MP3", ""))).toBe(true); // no type, extension case ignored
  });
  it("refuses anything else", () => {
    expect(acceptsFile(RESOURCES, file("x.exe", "application/x-msdownload"))).toBe(false);
    expect(acceptsFile("image/jpeg,image/png,image/webp", file("guide.pdf", "application/pdf"))).toBe(false);
  });
  it("understands wildcards like video/*", () => {
    expect(acceptsFile("video/*", file("level.mp4", "video/mp4"))).toBe(true);
    expect(acceptsFile("video/*", file("level.mp3", "audio/mpeg"))).toBe(false);
  });
  it("takes anything when accept is empty", () => {
    expect(acceptsFile("", file("x.bin", ""))).toBe(true);
  });
});

describe("video length and state note", () => {
  it("uses the stored length, and Bunny's only when none is stored", () => {
    expect(videoLength(300, null)).toBe(300);
    expect(videoLength(300, { state: "processing", percent: 10 })).toBe(300);
    expect(videoLength(0, { state: "ready", length: 61 })).toBe(61);
    expect(videoLength(0, { state: "processing", percent: 10 })).toBeNull();
    expect(videoLength(0, null)).toBeNull();
  });

  it("notes only a video that is not ready", () => {
    expect(videoStateNote(300, null)).toBeNull();
    expect(videoStateNote(0, { state: "ready", length: 61 })).toBeNull();
    expect(videoStateNote(0, { state: "processing", percent: 45 })).toBe("Processing 45%");
    expect(videoStateNote(0, { state: "failed" })).toBe("Processing failed: replace the video");
    expect(videoStateNote(0, { state: "missing" })).toBe("No video file yet");
    expect(videoStateNote(0, { state: "unknown" })).toBe("Could not check the video");
  });
});
