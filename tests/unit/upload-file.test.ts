import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * uploadFile sends small files in one request and larger ones through the
 * resumable (tus) endpoint, with Supabase's required settings.
 */

let supabaseUrl = "http://127.0.0.1:54321";
vi.mock("@/lib/env.public", () => ({
  publicEnv: {
    get NEXT_PUBLIC_SUPABASE_URL() {
      return supabaseUrl;
    },
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
  },
}));

const getSession = vi.fn(async () => ({ data: { session: { access_token: "token-123" } as { access_token: string } | null } }));
const upload = vi.fn<(path: string, file: File) => Promise<{ error: { message: string } | null }>>();
const from = vi.fn((bucket: string) => ({ upload: (path: string, file: File) => upload(path, file), bucket }));
vi.mock("@/lib/supabase/browser", () => ({
  createBrowserClient: () => ({
    storage: { from },
    auth: { getSession },
  }),
}));

type TusRequest = { setHeader: (name: string, value: string) => void };
type TusOptions = Record<string, unknown> & {
  onBeforeRequest: (req: TusRequest) => Promise<void>;
  onProgress: (sent: number, total: number) => void;
  onSuccess: () => void;
  onError: (e: Error) => void;
};
let tusOptions: TusOptions;
let tusFail: Error | null = null;
const start = vi.fn();
const findPreviousUploads = vi.fn(async () => [{ uploadUrl: "http://old/upload/1" }]);
const resumeFromPreviousUpload = vi.fn();
vi.mock("tus-js-client", () => ({
  Upload: class {
    constructor(_file: unknown, options: TusOptions) {
      tusOptions = options;
    }
    findPreviousUploads = findPreviousUploads;
    resumeFromPreviousUpload = resumeFromPreviousUpload;
    start = () => {
      start();
      if (tusFail) tusOptions.onError(tusFail);
      else {
        tusOptions.onProgress(3, 10);
        tusOptions.onSuccess();
      }
    };
  },
}));

const MB = 1024 * 1024;
const fileOfSize = (bytes: number) => new File([new Uint8Array(bytes)], "a.png", { type: "image/png" });

beforeEach(() => {
  supabaseUrl = "http://127.0.0.1:54321";
  tusFail = null;
  upload.mockReset();
  upload.mockResolvedValue({ error: null });
  start.mockClear();
  from.mockClear();
  findPreviousUploads.mockClear();
  resumeFromPreviousUpload.mockClear();
  getSession.mockClear();
  getSession.mockResolvedValue({ data: { session: { access_token: "token-123" } } });
});

describe("uploadFile", () => {
  it("uploads a file of 6 MB or less in one request", async () => {
    const { uploadFile } = await import("@/lib/storage");
    const file = fileOfSize(6 * MB);
    await uploadFile("avatars", "u/x.png", file);
    expect(from).toHaveBeenCalledWith("avatars");
    expect(upload).toHaveBeenCalledWith("u/x.png", file);
    expect(start).not.toHaveBeenCalled();
  });

  it("throws the storage error message", async () => {
    upload.mockResolvedValue({ error: { message: "The object exceeded the maximum allowed size" } });
    const { uploadFile } = await import("@/lib/storage");
    await expect(uploadFile("avatars", "u/x.png", fileOfSize(10))).rejects.toThrow(
      "The object exceeded the maximum allowed size",
    );
  });

  it("sends larger files through tus with the Supabase resumable settings", async () => {
    const { uploadFile } = await import("@/lib/storage");
    const progress = vi.fn();
    await uploadFile("resources", "course/y.pdf", fileOfSize(6 * MB + 1), progress);

    expect(start).toHaveBeenCalledTimes(1);
    expect(tusOptions.endpoint).toBe("http://127.0.0.1:54321/storage/v1/upload/resumable");
    expect(tusOptions.chunkSize).toBe(6 * MB);
    expect(tusOptions.uploadDataDuringCreation).toBe(true);
    expect(tusOptions.removeFingerprintOnSuccess).toBe(true);
    // The access token is set per request (below), not here: both would be sent.
    expect(tusOptions.headers).toEqual({ apikey: "anon-key" });
    const setHeader = vi.fn();
    await tusOptions.onBeforeRequest({ setHeader });
    expect(setHeader).toHaveBeenCalledWith("authorization", "Bearer token-123");
    expect(tusOptions.metadata).toEqual({
      bucketName: "resources",
      objectName: "course/y.pdf",
      contentType: "image/png",
    });
    expect(progress).toHaveBeenCalledWith(30);
  });

  it("uses the direct storage hostname on hosted projects", async () => {
    supabaseUrl = "https://abcdefgh.supabase.co";
    const { uploadFile } = await import("@/lib/storage");
    await uploadFile("resources", "p.pdf", fileOfSize(7 * MB));
    expect(tusOptions.endpoint).toBe("https://abcdefgh.storage.supabase.co/storage/v1/upload/resumable");
  });

  it("rejects when the resumable upload fails", async () => {
    tusFail = new Error("tus failed");
    const { uploadFile } = await import("@/lib/storage");
    await expect(uploadFile("resources", "p.pdf", fileOfSize(7 * MB))).rejects.toThrow("tus failed");
  });

  it("never resumes a previous upload, which may belong to another object path", async () => {
    const { uploadFile } = await import("@/lib/storage");
    await uploadFile("resources", "course/new.pdf", fileOfSize(7 * MB));
    expect(findPreviousUploads).not.toHaveBeenCalled();
    expect(resumeFromPreviousUpload).not.toHaveBeenCalled();
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("fetches a fresh session token before every request", async () => {
    const { uploadFile } = await import("@/lib/storage");
    await uploadFile("resources", "p.pdf", fileOfSize(7 * MB));

    getSession.mockResolvedValue({ data: { session: { access_token: "refreshed-token" } } });
    const setHeader = vi.fn();
    await tusOptions.onBeforeRequest({ setHeader });
    expect(setHeader).toHaveBeenCalledWith("authorization", "Bearer refreshed-token");
  });

  it("falls back to the token it started with when the session cannot be read before a request", async () => {
    const { uploadFile } = await import("@/lib/storage");
    await uploadFile("resources", "p.pdf", fileOfSize(7 * MB));

    getSession.mockResolvedValue({ data: { session: null } });
    const setHeader = vi.fn();
    await tusOptions.onBeforeRequest({ setHeader });
    expect(setHeader).toHaveBeenCalledWith("authorization", "Bearer token-123");
  });

  it("falls back to application/octet-stream when the file has no type", async () => {
    const { uploadFile } = await import("@/lib/storage");
    const untyped = new File([new Uint8Array(7 * MB)], "worksheet");
    await uploadFile("resources", "course/w", untyped);
    expect(tusOptions.metadata).toEqual({
      bucketName: "resources",
      objectName: "course/w",
      contentType: "application/octet-stream",
    });
  });
});
