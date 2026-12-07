import { publicEnv } from "@/lib/env.public";
import { createBrowserClient } from "@/lib/supabase/browser";

/**
 * Plain public CDN URL for an object in a public bucket (no signing, so it
 * can be cached). Only `thumbnails` is public.
 */
export function publicUrl(bucket: "thumbnails", path: string): string {
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return `${publicEnv.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${bucket}/${encoded}`;
}

const SIMPLE_UPLOAD_MAX_BYTES = 6 * 1024 * 1024;
/** Supabase requires resumable chunks of exactly 6 MB. */
const TUS_CHUNK_BYTES = 6 * 1024 * 1024;

/** Direct storage hostname on hosted projects, the API URL locally. */
function resumableEndpoint(): string {
  const url = new URL(publicEnv.NEXT_PUBLIC_SUPABASE_URL);
  if (url.hostname.endsWith(".supabase.co")) {
    const ref = url.hostname.slice(0, -".supabase.co".length);
    return `https://${ref}.storage.supabase.co/storage/v1/upload/resumable`;
  }
  return `${publicEnv.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/upload/resumable`;
}

/**
 * Browser upload to a new path (never overwrite, so the CDN cannot serve a
 * stale copy). Files up to 6 MB go in one request; larger ones use the
 * resumable (tus) protocol. Storage RLS decides whether the signed-in user
 * may write the path. `onProgress` receives 0-100 (resumable uploads only).
 * A resumable upload retries dropped requests itself but does not resume
 * after the page is reloaded.
 */
export async function uploadFile(
  bucket: string,
  path: string,
  file: File,
  onProgress?: (pct: number) => void,
): Promise<void> {
  const supabase = createBrowserClient();

  if (file.size <= SIMPLE_UPLOAD_MAX_BYTES) {
    const { error } = await supabase.storage.from(bucket).upload(path, file);
    if (error) throw new Error(error.message);
    return;
  }

  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Not signed in");

  const { Upload } = await import("tus-js-client");
  await new Promise<void>((resolve, reject) => {
    const upload = new Upload(file, {
      endpoint: resumableEndpoint(),
      headers: { apikey: publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY },
      // A long upload outlives the access token, so every request re-reads the
      // session (supabase-js refreshes it when it is close to expiring). The
      // header is set only here: setting it in `headers` too would send it twice.
      onBeforeRequest: async (req) => {
        const { data: current } = await supabase.auth.getSession();
        req.setHeader("authorization", `Bearer ${current.session?.access_token ?? token}`);
      },
      metadata: {
        bucketName: bucket,
        objectName: path,
        contentType: file.type || "application/octet-stream",
      },
      chunkSize: TUS_CHUNK_BYTES,
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      retryDelays: [0, 3000, 5000, 10000],
      onProgress: (sent, total) => onProgress?.(Math.round((sent / total) * 100)),
      onError: reject,
      onSuccess: () => resolve(),
    });
    // No resume from a previous upload: its fingerprint ignores the object
    // path, so it could continue an old upload to an old path while the
    // caller records the new one. Each call starts a fresh upload.
    upload.start();
  });
}
