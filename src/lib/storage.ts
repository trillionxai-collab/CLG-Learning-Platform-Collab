import { publicEnv } from "@/lib/env.public";

/**
 * Plain public CDN URL for an object in a public bucket (no signing, so it
 * can be cached). Only `thumbnails` is public.
 */
export function publicUrl(bucket: "thumbnails", path: string): string {
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return `${publicEnv.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${bucket}/${encoded}`;
}
