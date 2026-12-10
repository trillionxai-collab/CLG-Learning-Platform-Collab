import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const envMock: Record<string, string | undefined> = {};
vi.mock("@/lib/env", () => ({ env: envMock }));

const NOW_MS = 1_800_000_000_500; // fractional second on purpose
const NOW = 1_800_000_000;
const fetchMock = vi.fn<typeof fetch>();
const ID = "learn/lessons/0b9b3a9e-2f0e-4a51-9d55-5d2f4c1e7a10";
const TRANSFORMATION = "c_limit,h_720,w_1280,q_auto,vc_h264";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

beforeEach(() => {
  Object.assign(envMock, {
    CLOUDINARY_CLOUD_NAME: "demo-cloud",
    CLOUDINARY_API_KEY: "123456",
    CLOUDINARY_API_SECRET: "s3cret",
    CLOUDINARY_AUTH_TOKEN_KEY: undefined,
    CLOUDINARY_API_BASE: undefined,
  });
  vi.spyOn(Date, "now").mockReturnValue(NOW_MS);
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("LESSON_EAGER", () => {
  it("is the 720p H.264 MP4 made at upload", async () => {
    const { LESSON_EAGER } = await import("@/lib/cloudinary");
    expect(LESSON_EAGER).toBe(`${TRANSFORMATION}/mp4`);
  });
});

describe("newLessonPublicId", () => {
  it("is learn/lessons/<uuid>", async () => {
    const { newLessonPublicId } = await import("@/lib/cloudinary");
    expect(newLessonPublicId()).toMatch(/^learn\/lessons\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe("signVideoUpload", () => {
  it("signs the sorted upload fields with the API secret", async () => {
    const { signVideoUpload } = await import("@/lib/cloudinary");
    const { endpoint, fields } = signVideoUpload(ID);
    const expected = createHash("sha1")
      .update(`eager=${TRANSFORMATION}/mp4&eager_async=true&public_id=${ID}&timestamp=${NOW}&type=authenticated` + "s3cret")
      .digest("hex");
    expect(endpoint).toBe("https://api.cloudinary.com/v1_1/demo-cloud/video/upload");
    expect(fields).toEqual({
      api_key: "123456",
      timestamp: String(NOW),
      signature: expected,
      public_id: ID,
      type: "authenticated",
      eager: `${TRANSFORMATION}/mp4`,
      eager_async: "true",
    });
  });

  it("points at CLOUDINARY_API_BASE when it is set (tests)", async () => {
    envMock.CLOUDINARY_API_BASE = "http://127.0.0.1:4011";
    const { signVideoUpload } = await import("@/lib/cloudinary");
    expect(signVideoUpload(ID).endpoint).toBe("http://127.0.0.1:4011/v1_1/demo-cloud/video/upload");
  });
});

describe("signedVideoUrl", () => {
  it("is a signed URL for the 720p MP4 of the private video", async () => {
    const { signedVideoUrl } = await import("@/lib/cloudinary");
    const url = signedVideoUrl(ID);
    expect(url).toMatch(
      new RegExp(`^https://res\\.cloudinary\\.com/demo-cloud/video/authenticated/s--[A-Za-z0-9_-]{8}--/${TRANSFORMATION}/v1/${ID}\\.mp4$`),
    );
    expect(url).not.toContain("__cld_token__");
  });

  it("adds an expiring token when CLOUDINARY_AUTH_TOKEN_KEY is set", async () => {
    envMock.CLOUDINARY_AUTH_TOKEN_KEY = "a1b2c3d4e5f60718";
    const { signedVideoUrl } = await import("@/lib/cloudinary");
    const url = signedVideoUrl(ID, 600);
    expect(url).toContain("__cld_token__=");
    expect(url).toContain(`exp=${NOW + 600}`);
  });
});

describe("getVideo", () => {
  it("asks the Admin API with Basic auth and media metadata", async () => {
    fetchMock.mockResolvedValue(json({ derived: [], duration: 10 }));
    const { getVideo } = await import("@/lib/cloudinary");
    await getVideo(ID);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`https://api.cloudinary.com/v1_1/demo-cloud/resources/video/authenticated/${ID}?media_metadata=true`);
    expect(new Headers(init?.headers).get("Authorization")).toBe(`Basic ${Buffer.from("123456:s3cret").toString("base64")}`);
  });

  it("is null when the video was never uploaded", async () => {
    fetchMock.mockResolvedValue(json({ error: { message: "Resource not found" } }, 404));
    const { getVideo } = await import("@/lib/cloudinary");
    await expect(getVideo(ID)).resolves.toBeNull();
  });

  it("is not ready until the 720p MP4 exists", async () => {
    fetchMock.mockResolvedValue(
      json({ duration: 90.6, derived: [{ transformation: TRANSFORMATION, format: "webm" }, { transformation: "w_100", format: "mp4" }] }),
    );
    const { getVideo } = await import("@/lib/cloudinary");
    await expect(getVideo(ID)).resolves.toEqual({ ready: false, durationSeconds: 91 });
  });

  it("is ready with the rounded duration once the 720p MP4 exists", async () => {
    fetchMock.mockResolvedValue(json({ duration: 90.6, derived: [{ transformation: TRANSFORMATION, format: "mp4" }] }));
    const { getVideo } = await import("@/lib/cloudinary");
    await expect(getVideo(ID)).resolves.toEqual({ ready: true, durationSeconds: 91 });
  });

  it("throws on other errors", async () => {
    fetchMock.mockResolvedValue(json({ error: { message: "boom" } }, 500));
    const { getVideo } = await import("@/lib/cloudinary");
    await expect(getVideo(ID)).rejects.toThrow(/500/);
  });
});

describe("deleteVideo", () => {
  it("posts a signed destroy that also clears the CDN", async () => {
    fetchMock.mockResolvedValue(json({ result: "ok" }));
    const { deleteVideo } = await import("@/lib/cloudinary");
    await deleteVideo(ID);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.cloudinary.com/v1_1/demo-cloud/video/destroy");
    expect(init?.method).toBe("POST");
    const form = init?.body as FormData;
    const expected = createHash("sha1")
      .update(`invalidate=true&public_id=${ID}&timestamp=${NOW}&type=authenticated` + "s3cret")
      .digest("hex");
    expect(Object.fromEntries(form.entries())).toEqual({
      api_key: "123456",
      timestamp: String(NOW),
      signature: expected,
      public_id: ID,
      type: "authenticated",
      invalidate: "true",
    });
  });

  it("counts a video that is already gone as deleted", async () => {
    fetchMock.mockResolvedValue(json({ result: "not found" }));
    const { deleteVideo } = await import("@/lib/cloudinary");
    await expect(deleteVideo(ID)).resolves.toBeUndefined();
  });

  it("throws on any other result", async () => {
    fetchMock.mockResolvedValue(json({ result: "error" }));
    const { deleteVideo } = await import("@/lib/cloudinary");
    await expect(deleteVideo(ID)).rejects.toThrow(/Cloudinary deleteVideo/);
  });
});
