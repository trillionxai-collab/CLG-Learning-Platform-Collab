import "server-only";
import { randomUUID } from "node:crypto";
import { v2 as cloudinary } from "cloudinary";
import { env } from "@/lib/env";

/**
 * Lesson videos in Cloudinary. Every video is uploaded as a private
 * (`authenticated`) asset, so it can only be fetched through a URL signed
 * here. Cloudinary cannot transform private assets on the fly, so the one
 * version learners watch (720p H.264 MP4) is made at upload time and the
 * delivery URL must name exactly that transformation.
 *
 * The SDK is used only for signing (pure functions, options passed per
 * call). The two API calls use fetch, so tests can point them at a local
 * mock through `CLOUDINARY_API_BASE`. Server-only: the API secret and the
 * token key never leave the server.
 */

const LESSON_TRANSFORMATION = "c_limit,h_720,w_1280,q_auto,vc_h264";
const LESSON_FORMAT = "mp4";
export const LESSON_EAGER = `${LESSON_TRANSFORMATION}/${LESSON_FORMAT}`;

const DEFAULT_API_BASE = "https://api.cloudinary.com";

/** The API base. Only tests set `CLOUDINARY_API_BASE` (a local mock). */
function apiBase(): string {
  return `${env.CLOUDINARY_API_BASE ?? DEFAULT_API_BASE}/v1_1/${env.CLOUDINARY_CLOUD_NAME}`;
}

/** Signs `params` like Cloudinary's Upload API expects and adds the key. */
function signed(params: Record<string, string>): Record<string, string> {
  const signature = cloudinary.utils.api_sign_request(params, env.CLOUDINARY_API_SECRET);
  return { api_key: env.CLOUDINARY_API_KEY, ...params, signature };
}

const nowSeconds = () => String(Math.floor(Date.now() / 1000));

export function newLessonPublicId(): string {
  return `learn/lessons/${randomUUID()}`;
}

/**
 * What the browser needs to upload a video straight to Cloudinary: the
 * endpoint and the signed form fields (valid for an hour). The 720p copy is
 * made in the background (`eager_async`).
 */
/** What the browser needs to send one upload: where to POST and the signed form fields. */
export type SignedUpload = { endpoint: string; fields: Record<string, string> };

export function signVideoUpload(publicId: string): SignedUpload {
  return {
    endpoint: `${apiBase()}/video/upload`,
    fields: signed({
      timestamp: nowSeconds(),
      public_id: publicId,
      type: "authenticated",
      eager: LESSON_EAGER,
      eager_async: "true",
    }),
  };
}

/**
 * Signed delivery URL of the 720p MP4. Only for lessons the viewer may
 * watch. With `CLOUDINARY_AUTH_TOKEN_KEY` set (a premium Cloudinary feature)
 * it also carries a token that expires after `ttlSeconds`; without it the
 * signed URL does not expire.
 */
export function signedVideoUrl(publicId: string, ttlSeconds = 3600): string {
  const tokenKey = env.CLOUDINARY_AUTH_TOKEN_KEY;
  return cloudinary.url(publicId, {
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    resource_type: "video",
    type: "authenticated",
    sign_url: true,
    secure: true,
    raw_transformation: LESSON_TRANSFORMATION,
    format: LESSON_FORMAT,
    urlAnalytics: false,
    ...(tokenKey ? { auth_token: { key: tokenKey, expiration: Math.floor(Date.now() / 1000) + ttlSeconds } } : {}),
  });
}

/**
 * The video's state, or null when nothing was uploaded under this id.
 * `ready` means the 720p MP4 exists, so the lesson can be published.
 */
export async function getVideo(publicId: string): Promise<{ ready: boolean; durationSeconds: number } | null> {
  const auth = Buffer.from(`${env.CLOUDINARY_API_KEY}:${env.CLOUDINARY_API_SECRET}`).toString("base64");
  const res = await fetch(`${apiBase()}/resources/video/authenticated/${publicId}?media_metadata=true`, {
    headers: { Authorization: `Basic ${auth}` },
    cache: "no-store",
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Cloudinary getVideo failed: HTTP ${res.status}`);
  const body = (await res.json()) as { duration?: unknown; derived?: Array<{ transformation?: unknown; format?: unknown }> };
  return {
    ready: (body.derived ?? []).some((d) => d.transformation === LESSON_TRANSFORMATION && d.format === LESSON_FORMAT),
    durationSeconds: typeof body.duration === "number" ? Math.round(body.duration) : 0,
  };
}

/** Deletes a video and clears it from the CDN. One that is already gone counts as deleted. */
export async function deleteVideo(publicId: string): Promise<void> {
  const form = new FormData();
  const fields = signed({ timestamp: nowSeconds(), public_id: publicId, type: "authenticated", invalidate: "true" });
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  const res = await fetch(`${apiBase()}/video/destroy`, { method: "POST", body: form });
  const body = (await res.json().catch(() => ({}))) as { result?: unknown };
  if (!res.ok || (body.result !== "ok" && body.result !== "not found")) {
    throw new Error(`Cloudinary deleteVideo failed: HTTP ${res.status} ${String(body.result ?? "")}`.trim());
  }
}
