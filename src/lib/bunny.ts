import "server-only";
import { createHash } from "node:crypto";
import type { VideoState } from "@/lib/content-utils";
import { env } from "@/lib/env";

/**
 * Token-authenticated Bunny Stream embed URL. The token is
 * `sha256_hex(BUNNY_TOKEN_KEY + videoId + expires)`; Bunny rejects the embed
 * once `expires` (unix seconds) has passed. Server-only: the key never
 * leaves the server, and for locked lessons this must not be called at all.
 * `autoplay` asks the player to start by itself, where the browser allows it.
 */
export function signEmbedUrl(videoId: string, ttlSeconds = 3600, options: { autoplay?: boolean } = {}): string {
  const expires = Math.floor(Date.now() / 1000) + ttlSeconds;
  const token = createHash("sha256")
    .update(`${env.BUNNY_TOKEN_KEY}${videoId}${expires}`)
    .digest("hex");
  return `https://player.mediadelivery.net/embed/${env.BUNNY_LIBRARY_ID}/${videoId}?token=${token}&expires=${expires}${options.autoplay ? "&autoplay=true" : ""}`;
}

const DEFAULT_API_BASE = "https://video.bunnycdn.com";
const TUS_ENDPOINT = "https://video.bunnycdn.com/tusupload";
const TUS_SIGNATURE_TTL_SECONDS = 24 * 60 * 60;

/** The Stream API base. Only tests set `BUNNY_API_BASE` (a local mock). */
function apiBase(): string {
  return env.BUNNY_API_BASE ?? DEFAULT_API_BASE;
}

/** A page or a button waits for these answers, so a silent Bunny must not hold it for long. */
const READ_TIMEOUT_MS = 5000;

function accessHeaders(): Record<string, string> {
  return { AccessKey: env.BUNNY_API_KEY, "Content-Type": "application/json" };
}

/** Creates an empty video in the library and returns its id (Bunny calls it `guid`). */
export async function createVideo(title: string): Promise<string> {
  const res = await fetch(`${apiBase()}/library/${env.BUNNY_LIBRARY_ID}/videos`, {
    method: "POST",
    headers: accessHeaders(),
    body: JSON.stringify({ title }),
  });
  if (!res.ok) throw new Error(`Bunny createVideo failed: HTTP ${res.status}`);
  const body = (await res.json()) as { guid?: unknown };
  if (typeof body.guid !== "string" || !body.guid) throw new Error("Bunny createVideo returned no video id");
  return body.guid;
}

/**
 * What the browser needs to upload straight to Bunny with tus: the endpoint
 * and signed headers. The signature is
 * `sha256_hex(libraryId + apiKey + expire + videoId)` and lasts 24 hours so
 * slow uploads of large files do not run out of time. Server-only: the API
 * key never leaves the server, only the signature does.
 */
export function signTusUpload(videoId: string): { endpoint: string; headers: Record<string, string> } {
  const expire = Math.floor(Date.now() / 1000) + TUS_SIGNATURE_TTL_SECONDS;
  const signature = createHash("sha256")
    .update(`${env.BUNNY_LIBRARY_ID}${env.BUNNY_API_KEY}${expire}${videoId}`)
    .digest("hex");
  return {
    endpoint: TUS_ENDPOINT,
    headers: {
      AuthorizationSignature: signature,
      AuthorizationExpire: String(expire),
      VideoId: videoId,
      LibraryId: env.BUNNY_LIBRARY_ID,
    },
  };
}

/** `encodeProgress` runs 0-100; `length` is the duration in seconds. */
export async function getVideo(videoId: string): Promise<{ encodeProgress: number; length: number }> {
  const res = await fetch(`${apiBase()}/library/${env.BUNNY_LIBRARY_ID}/videos/${encodeURIComponent(videoId)}`, {
    headers: accessHeaders(),
    cache: "no-store",
    signal: AbortSignal.timeout(READ_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Bunny getVideo failed: HTTP ${res.status}`);
  const body = (await res.json()) as { encodeProgress?: unknown; length?: unknown };
  return {
    encodeProgress: typeof body.encodeProgress === "number" ? body.encodeProgress : 0,
    length: typeof body.length === "number" ? body.length : 0,
  };
}

/**
 * What an admin list shows for a video with no stored length. Bunny's
 * `status`: 0 created (no file yet), 1-3 uploaded/processing, 4 finished,
 * 5 error, 6 upload failed. Never throws: a Bunny failure, or no
 * answer in 5 seconds, is `unknown`.
 */
export async function getVideoState(videoId: string): Promise<VideoState> {
  try {
    const res = await fetch(`${apiBase()}/library/${env.BUNNY_LIBRARY_ID}/videos/${encodeURIComponent(videoId)}`, {
      headers: accessHeaders(),
      cache: "no-store",
      signal: AbortSignal.timeout(READ_TIMEOUT_MS),
    });
    if (res.status === 404) return { state: "missing" };
    if (!res.ok) return { state: "unknown" };
    const body = (await res.json()) as { status?: unknown; encodeProgress?: unknown; length?: unknown };
    const status = typeof body.status === "number" ? body.status : null;
    const percent = typeof body.encodeProgress === "number" ? body.encodeProgress : 0;
    if (status === 5 || status === 6) return { state: "failed" };
    if (percent === 100) return { state: "ready", length: typeof body.length === "number" ? Math.round(body.length) : 0 };
    if (status === 0) return { state: "missing" };
    return { state: "processing", percent };
  } catch {
    return { state: "unknown" };
  }
}

/** Deletes a video. One that is already gone (404) counts as deleted. */
export async function deleteVideo(videoId: string): Promise<void> {
  const res = await fetch(`${apiBase()}/library/${env.BUNNY_LIBRARY_ID}/videos/${encodeURIComponent(videoId)}`, {
    method: "DELETE",
    headers: accessHeaders(),
  });
  if (!res.ok && res.status !== 404) throw new Error(`Bunny deleteVideo failed: HTTP ${res.status}`);
}
