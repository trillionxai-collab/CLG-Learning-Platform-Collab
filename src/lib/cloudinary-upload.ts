/**
 * Browser side of a lesson video upload: sends the file straight to
 * Cloudinary in 6 MB chunks (Cloudinary's chunked upload: every chunk is a
 * POST with the signed fields, one `X-Unique-Upload-Id` and its
 * `Content-Range`). The server never sees the bytes.
 *
 * A chunk is tried 3 times (after 0, 1 and 3 seconds) before `start()`
 * rejects. Calling `start()` again continues from that chunk with the same
 * upload id. Pass freshly signed fields, because Cloudinary refuses a
 * signature older than an hour.
 */

const CHUNK_BYTES = 6 * 1024 * 1024;
const RETRY_DELAYS_MS = [0, 1000, 3000];

type SignedUpload = { endpoint: string; fields: Record<string, string> };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function sendChunk(signed: SignedUpload, chunk: Blob, headers: Record<string, string>): Promise<{ done: boolean }> {
  const form = new FormData();
  for (const [name, value] of Object.entries(signed.fields)) form.append(name, value);
  form.append("file", chunk);
  const res = await fetch(signed.endpoint, { method: "POST", headers, body: form });
  const body = (await res.json().catch(() => ({}))) as { done?: unknown; error?: { message?: unknown } };
  if (!res.ok) {
    throw new Error(typeof body.error?.message === "string" ? body.error.message : `Upload failed: HTTP ${res.status}`);
  }
  return { done: body.done !== false };
}

export function createChunkedUpload(
  file: Blob,
  opts: { onProgress(percent: number): void },
): { start(signed: SignedUpload): Promise<void> } {
  const uploadId = crypto.randomUUID();
  let offset = 0; // first byte not yet accepted by Cloudinary

  return {
    async start(signed) {
      if (file.size === 0) throw new Error("The file is empty.");
      while (offset < file.size) {
        const end = Math.min(offset + CHUNK_BYTES, file.size) - 1;
        const headers = { "X-Unique-Upload-Id": uploadId, "Content-Range": `bytes ${offset}-${end}/${file.size}` };
        let result: { done: boolean } | undefined;
        let lastError: unknown;
        for (const delay of RETRY_DELAYS_MS) {
          await wait(delay);
          try {
            result = await sendChunk(signed, file.slice(offset, end + 1), headers);
            break;
          } catch (error) {
            lastError = error;
          }
        }
        if (!result) throw lastError instanceof Error ? lastError : new Error("Upload failed");
        offset = end + 1;
        opts.onProgress(Math.round((offset / file.size) * 100));
        if (result.done && offset < file.size) throw new Error("Upload ended early");
      }
    },
  };
}
