import "server-only";
import { createHash } from "node:crypto";
import { env } from "@/lib/env";

/**
 * Token-authenticated Bunny Stream embed URL. The token is
 * `sha256_hex(BUNNY_TOKEN_KEY + videoId + expires)`; Bunny rejects the embed
 * once `expires` (unix seconds) has passed. Server-only: the key never
 * leaves the server, and for locked lessons this must not be called at all.
 */
export function signEmbedUrl(videoId: string, ttlSeconds = 3600): string {
  const expires = Math.floor(Date.now() / 1000) + ttlSeconds;
  const token = createHash("sha256")
    .update(`${env.BUNNY_TOKEN_KEY}${videoId}${expires}`)
    .digest("hex");
  return `https://player.mediadelivery.net/embed/${env.BUNNY_LIBRARY_ID}/${videoId}?token=${token}&expires=${expires}`;
}
