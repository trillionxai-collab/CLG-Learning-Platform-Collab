import type { Upload } from "tus-js-client";

export type TusTarget = { endpoint: string; headers: Record<string, string> };

/**
 * Sends a video file from the browser straight to Bunny with tus, using the
 * signed headers from the server. Retries on its own; after that `onError`
 * fires and `upload.start()` continues from Bunny's offset.
 */
export async function startBunnyUpload(
  file: File,
  title: string,
  target: TusTarget,
  on: { progress: (percent: number) => void; error: (message: string) => void; success: () => void },
): Promise<Upload> {
  const { Upload } = await import("tus-js-client");
  const upload = new Upload(file, {
    endpoint: target.endpoint,
    headers: target.headers,
    metadata: { filetype: file.type || "video/mp4", title },
    // Our own fingerprint would only matter after a page reload, where the
    // Bunny video is new anyway: never resume another video's upload.
    storeFingerprintForResuming: false,
    retryDelays: [0, 1000, 3000, 5000, 10000],
    onProgress: (sent, total) => on.progress(Math.round((sent / total) * 100)),
    onError: (e) => on.error(e.message),
    onSuccess: () => on.success(),
  });
  upload.start();
  return upload;
}
