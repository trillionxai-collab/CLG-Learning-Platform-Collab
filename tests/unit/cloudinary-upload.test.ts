import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createChunkedUpload } from "@/lib/cloudinary-upload";

const MB = 1024 * 1024;
const TOTAL = 13 * MB; // 13631488: chunks of 6 MB, 6 MB, 1 MB
const fetchMock = vi.fn<typeof fetch>();

const signed = (signature: string) => ({
  endpoint: "https://api.cloudinary.com/v1_1/demo-cloud/video/upload",
  fields: { api_key: "123", timestamp: "1800000000", signature, public_id: "learn/lessons/x", type: "authenticated" },
});

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

/** Replies like Cloudinary: `done: false` until the chunk that ends at the last byte. */
function cloudinaryLike(init?: RequestInit) {
  const range = new Headers(init?.headers).get("Content-Range") ?? "";
  const [, end, total] = /bytes \d+-(\d+)\/(\d+)/.exec(range) ?? [];
  return Promise.resolve(Number(end) + 1 === Number(total) ? reply({ done: true, public_id: "learn/lessons/x" }) : reply({ done: false }));
}

const calls = () =>
  fetchMock.mock.calls.map(([url, init]) => {
    const headers = new Headers(init?.headers);
    const form = init?.body as FormData;
    return {
      url,
      range: headers.get("Content-Range"),
      id: headers.get("X-Unique-Upload-Id"),
      signature: form.get("signature"),
      fileSize: (form.get("file") as Blob).size,
      fields: Object.fromEntries([...form.entries()].filter(([k]) => k !== "file")),
    };
  });

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("createChunkedUpload", () => {
  it("sends 6 MB chunks with Content-Range, one upload id and every signed field", async () => {
    fetchMock.mockImplementation((_url, init) => cloudinaryLike(init));
    const upload = createChunkedUpload(new Blob([new Uint8Array(TOTAL)]), { onProgress: () => {} });
    await upload.start(signed("sig-1"));

    const sent = calls();
    expect(sent.map((c) => c.range)).toEqual([
      "bytes 0-6291455/13631488",
      "bytes 6291456-12582911/13631488",
      "bytes 12582912-13631487/13631488",
    ]);
    expect(sent.map((c) => c.fileSize)).toEqual([6 * MB, 6 * MB, 1 * MB]);
    expect(new Set(sent.map((c) => c.id)).size).toBe(1);
    expect(sent[0].id).toMatch(/^[0-9a-f-]{36}$/);
    for (const c of sent) {
      expect(c.url).toBe("https://api.cloudinary.com/v1_1/demo-cloud/video/upload");
      expect(c.fields).toEqual(signed("sig-1").fields);
    }
  });

  it("reports 100 only after the last chunk is accepted", async () => {
    fetchMock.mockImplementation((_url, init) => cloudinaryLike(init));
    const progress: number[] = [];
    const upload = createChunkedUpload(new Blob([new Uint8Array(TOTAL)]), { onProgress: (p) => progress.push(p) });
    await upload.start(signed("sig-1"));
    expect(progress).toEqual([46, 92, 100]);
  });

  it("retries a failed chunk, then rejects with Cloudinary's message after 3 tries", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation((_url, init) => {
      const range = new Headers(init?.headers).get("Content-Range");
      if (range?.startsWith("bytes 6291456-")) return Promise.resolve(reply({ error: { message: "Stale request" } }, 400));
      return cloudinaryLike(init);
    });
    const upload = createChunkedUpload(new Blob([new Uint8Array(TOTAL)]), { onProgress: () => {} });
    const result = upload.start(signed("sig-1")).then(
      () => "resolved",
      (e: Error) => e.message,
    );
    await vi.runAllTimersAsync();
    expect(await result).toBe("Stale request");
    expect(calls().map((c) => c.range)).toEqual([
      "bytes 0-6291455/13631488",
      "bytes 6291456-12582911/13631488",
      "bytes 6291456-12582911/13631488",
      "bytes 6291456-12582911/13631488",
    ]);
  });

  it("resumes at the failed chunk with fresh fields and the same upload id", async () => {
    vi.useFakeTimers();
    let failing = true;
    fetchMock.mockImplementation((_url, init) => {
      const range = new Headers(init?.headers).get("Content-Range");
      if (failing && range?.startsWith("bytes 6291456-")) return Promise.reject(new TypeError("Failed to fetch"));
      return cloudinaryLike(init);
    });
    const upload = createChunkedUpload(new Blob([new Uint8Array(TOTAL)]), { onProgress: () => {} });
    const first = upload.start(signed("sig-1")).catch(() => "rejected");
    await vi.runAllTimersAsync();
    expect(await first).toBe("rejected");

    const firstId = calls()[0].id;
    failing = false;
    vi.useRealTimers(); // the resumed chunks succeed on their first try (0 ms wait)
    fetchMock.mockClear();
    await upload.start(signed("sig-2"));
    const resumed = calls();
    expect(resumed.map((c) => c.range)).toEqual(["bytes 6291456-12582911/13631488", "bytes 12582912-13631487/13631488"]);
    expect(resumed.every((c) => c.signature === "sig-2")).toBe(true);
    expect(resumed.every((c) => c.id === firstId)).toBe(true);
  });
});
