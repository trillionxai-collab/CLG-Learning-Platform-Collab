import { createStore, del, get, set, type UseStore } from "idb-keyval";
import type { PendingImage } from "@/lib/image-crop";

/**
 * Unsaved admin form changes, kept in this browser's IndexedDB (like
 * WordPress's or GitHub's local drafts) so a refresh does not lose them.
 * Nothing goes to the server. A draft older than 7 days is dropped.
 */

export type DraftForm = "course" | "lesson" | "lesson-new" | "resource";

export type Draft<F> = {
  savedAt: number;
  /** The record's `updated_at` when the draft was started; null for a new record. */
  baseUpdatedAt: string | null;
  fields: F;
  /** A cropped image not uploaded yet (Blobs are stored as they are). */
  image: PendingImage | null;
};

export const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

let store: UseStore | null = null;
const drafts = () => (store ??= createStore("cannalogic-drafts", "drafts"));

/** `draft:{user}:{form}:{id}`; `id` is the record id, the course id for `lesson-new`, or "new". */
export function draftKey(userId: string, form: DraftForm, id: string): string {
  return `draft:${userId}:${form}:${id}`;
}

/** The draft id of a new resource started from this course and video ("-" for none). */
export function newResourceDraftId(courseId: string, lessonId: string): string {
  return `new:${courseId || "-"}:${lessonId || "-"}`;
}

export async function saveDraft<F>(key: string, draft: Draft<F>): Promise<void> {
  await set(key, draft, drafts());
}

export async function loadDraft<F>(key: string, now: number = Date.now()): Promise<Draft<F> | null> {
  const draft = await get<Draft<F>>(key, drafts());
  if (!draft) return null;
  if (now - draft.savedAt > DRAFT_MAX_AGE_MS) {
    await deleteDraft(key);
    return null;
  }
  return draft;
}

export async function deleteDraft(key: string): Promise<void> {
  await del(key, drafts());
}
