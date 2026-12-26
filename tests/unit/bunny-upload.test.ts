import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const envMock: Record<string, string | undefined> = {
  BUNNY_LIBRARY_ID: "12345",
  BUNNY_API_KEY: "api-key",
  BUNNY_TOKEN_KEY: "token-key",
  BUNNY_API_BASE: undefined,
};
vi.mock("@/lib/env", () => ({ env: envMock }));

const NOW_MS = 1_800_000_000_500; // fractional second on purpose
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.spyOn(Date, "now").mockReturnValue(NOW_MS);
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  envMock.BUNNY_API_BASE = undefined;
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("signTusUpload", () => {
  it("returns the Bunny TUS endpoint and the signed upload headers", async () => {
    const { signTusUpload } = await import("@/lib/bunny");
    const expire = Math.floor(NOW_MS / 1000) + 24 * 3600;
    const signature = createHash("sha256").update(`12345` + `api-key` + expire + `vid-1`).digest("hex");

    expect(signTusUpload("vid-1")).toEqual({
      endpoint: "https://video.bunnycdn.com/tusupload",
      headers: {
        AuthorizationSignature: signature,
        AuthorizationExpire: String(expire),
        VideoId: "vid-1",
        LibraryId: "12345",
      },
    });
  });

  it("expires in whole seconds, about 24 hours ahead", async () => {
    const { signTusUpload } = await import("@/lib/bunny");
    const expire = signTusUpload("vid-1").headers.AuthorizationExpire;
    expect(expire).toMatch(/^\d+$/);
    expect(Number(expire)).toBe(Math.floor(NOW_MS / 1000) + 86_400);
  });

  it("signs the video id it is given", async () => {
    const { signTusUpload } = await import("@/lib/bunny");
    expect(signTusUpload("a").headers.AuthorizationSignature).not.toBe(
      signTusUpload("b").headers.AuthorizationSignature,
    );
  });
});

describe("createVideo", () => {
  it("posts the title to the library's videos with the AccessKey and returns the guid", async () => {
    fetchMock.mockResolvedValue(json({ guid: "new-guid", title: "Level 1" }));
    const { createVideo } = await import("@/lib/bunny");

    await expect(createVideo("Level 1")).resolves.toBe("new-guid");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://video.bunnycdn.com/library/12345/videos");
    expect(init?.method).toBe("POST");
    expect((init?.headers as Record<string, string>).AccessKey).toBe("api-key");
    expect(JSON.parse(init?.body as string)).toEqual({ title: "Level 1" });
  });

  it("uses BUNNY_API_BASE when set (tests only)", async () => {
    envMock.BUNNY_API_BASE = "http://127.0.0.1:4011";
    fetchMock.mockResolvedValue(json({ guid: "g" }));
    const { createVideo } = await import("@/lib/bunny");
    await createVideo("x");
    expect(fetchMock.mock.calls[0][0]).toBe("http://127.0.0.1:4011/library/12345/videos");
  });

  it("throws when Bunny answers with an error", async () => {
    fetchMock.mockResolvedValue(json({}, 401));
    const { createVideo } = await import("@/lib/bunny");
    await expect(createVideo("x")).rejects.toThrow("Bunny createVideo failed: HTTP 401");
  });

  it("throws when the response has no guid", async () => {
    fetchMock.mockResolvedValue(json({}));
    const { createVideo } = await import("@/lib/bunny");
    await expect(createVideo("x")).rejects.toThrow("no video id");
  });
});

describe("getVideo", () => {
  it("returns the encode progress and length", async () => {
    fetchMock.mockResolvedValue(json({ guid: "v", encodeProgress: 40, length: 765, status: 3 }));
    const { getVideo } = await import("@/lib/bunny");

    await expect(getVideo("v")).resolves.toEqual({ encodeProgress: 40, length: 765 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://video.bunnycdn.com/library/12345/videos/v");
    expect((init?.headers as Record<string, string>).AccessKey).toBe("api-key");
  });

  it("throws when Bunny answers with an error", async () => {
    fetchMock.mockResolvedValue(json({}, 404));
    const { getVideo } = await import("@/lib/bunny");
    await expect(getVideo("v")).rejects.toThrow("Bunny getVideo failed: HTTP 404");
  });
});

describe("a Bunny that does not answer", () => {
  it("is given up on after 5 seconds when reading, never when creating or deleting", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    fetchMock.mockImplementation(async () => json({ guid: "g", status: 4, encodeProgress: 100, length: 60 }));
    const bunny = await import("@/lib/bunny");
    await bunny.getVideo("v");
    await bunny.getVideoState("v");
    expect(timeout.mock.calls).toEqual([[5000], [5000]]);
    for (const [i, call] of fetchMock.mock.calls.entries()) expect(call[1]?.signal).toBe(timeout.mock.results[i].value);

    await bunny.createVideo("t");
    await bunny.deleteVideo("v");
    expect(timeout).toHaveBeenCalledTimes(2);
    timeout.mockRestore();
  });
});

describe("getVideoState", () => {
  const state = async (response: Response | Error) => {
    if (response instanceof Error) fetchMock.mockRejectedValue(response);
    else fetchMock.mockResolvedValue(response);
    const { getVideoState } = await import("@/lib/bunny");
    return getVideoState("v");
  };

  it("is ready with the rounded length once encoding is done", async () => {
    expect(await state(json({ status: 4, encodeProgress: 100, length: 60.6 }))).toEqual({ state: "ready", length: 61 });
  });

  it("is processing with the percent while Bunny encodes", async () => {
    expect(await state(json({ status: 3, encodeProgress: 45, length: 0 }))).toEqual({ state: "processing", percent: 45 });
  });

  it("is failed on Bunny's error statuses", async () => {
    expect(await state(json({ status: 5, encodeProgress: 10 }))).toEqual({ state: "failed" });
    expect(await state(json({ status: 6, encodeProgress: 0 }))).toEqual({ state: "failed" });
  });

  it("is missing when no file reached Bunny or the video is gone", async () => {
    expect(await state(json({ status: 0, encodeProgress: 0 }))).toEqual({ state: "missing" });
    expect(await state(json({}, 404))).toEqual({ state: "missing" });
  });

  it("is unknown, never thrown, when Bunny cannot be asked", async () => {
    expect(await state(json({}, 500))).toEqual({ state: "unknown" });
    expect(await state(new Error("network down"))).toEqual({ state: "unknown" });
  });
});

describe("deleteVideo", () => {
  it("deletes the video", async () => {
    fetchMock.mockResolvedValue(json({ success: true }));
    const { deleteVideo } = await import("@/lib/bunny");
    await deleteVideo("v");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://video.bunnycdn.com/library/12345/videos/v");
    expect(init?.method).toBe("DELETE");
  });

  it("treats a video that is already gone as deleted", async () => {
    fetchMock.mockResolvedValue(json({}, 404));
    const { deleteVideo } = await import("@/lib/bunny");
    await expect(deleteVideo("v")).resolves.toBeUndefined();
  });

  it("throws on other errors", async () => {
    fetchMock.mockResolvedValue(json({}, 500));
    const { deleteVideo } = await import("@/lib/bunny");
    await expect(deleteVideo("v")).rejects.toThrow("Bunny deleteVideo failed: HTTP 500");
  });
});
