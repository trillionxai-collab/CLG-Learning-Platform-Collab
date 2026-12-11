/**
 * Browser-only: uploads a cropped image when the admin saves, never before.
 * Each upload goes to a new `{folder}/{uuid}.{ext}` path in the public
 * `thumbnails` bucket, so the CDN never serves a stale copy.
 */
import { objectPath } from "@/lib/content-utils";
import { extensionFor, type PendingImage, type PickedImage } from "@/lib/image-crop";
import { uploadFile } from "@/lib/storage";
import { createBrowserClient } from "@/lib/supabase/browser";

async function put(folder: string, blob: Blob): Promise<string> {
  const ext = extensionFor(blob.type);
  const path = objectPath(folder, `image.${ext}`, crypto.randomUUID());
  await uploadFile("thumbnails", path, new File([blob], `image.${ext}`, { type: blob.type }));
  return path;
}

/** Deletes objects uploaded for a save that did not happen. Never throws. */
export async function removeUploaded(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  try {
    const { error } = await createBrowserClient().storage.from("thumbnails").remove(paths);
    if (error) console.error(`Could not remove unused images: ${error.message}`);
  } catch (e) {
    console.error("Could not remove unused images", e);
  }
}

/** Uploads the new source (if any) and the output; on failure removes what it uploaded. */
export async function uploadPending(
  pending: PendingImage,
  folder: string,
): Promise<{ image: PickedImage; uploaded: string[] }> {
  const uploaded: string[] = [];
  try {
    let sourcePath = pending.sourcePath;
    if (pending.source) {
      sourcePath = await put(folder, pending.source);
      uploaded.push(sourcePath);
    }
    const path = await put(folder, pending.output);
    uploaded.push(path);
    return { image: { path, sourcePath, crop: pending.crop }, uploaded };
  } catch (e) {
    await removeUploaded(uploaded);
    throw e;
  }
}

/**
 * Runs a save with the pending image uploaded first. When the save fails
 * (`ok: false` or a throw), the files it uploaded are removed again.
 */
export async function saveWithImage<R extends { ok: boolean }>(
  pending: PendingImage | null,
  folder: string,
  save: (image: PickedImage | undefined) => Promise<R>,
): Promise<R> {
  if (!pending) return save(undefined);
  const { image, uploaded } = await uploadPending(pending, folder);
  try {
    const result = await save(image);
    if (!result.ok) await removeUploaded(uploaded);
    return result;
  } catch (e) {
    await removeUploaded(uploaded);
    throw e;
  }
}
