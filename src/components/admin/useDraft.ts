"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { deleteDraft, draftKey, loadDraft, saveDraft, type Draft, type DraftForm } from "@/lib/drafts";
import type { PendingImage } from "@/lib/image-crop";
import { createBrowserClient } from "@/lib/supabase/browser";

async function currentUserId(): Promise<string | null> {
  const { data } = await createBrowserClient().auth.getSession();
  return data.session?.user.id ?? null;
}

/** True when this browser holds a draft for the form (the "Unsaved changes" chips). */
export async function hasDraft(form: DraftForm, id: string): Promise<boolean> {
  const userId = await currentUserId();
  return userId ? (await loadDraft(draftKey(userId, form, id))) !== null : false;
}

/**
 * Keeps a form's unsaved changes in IndexedDB. On mount it loads the draft
 * once and hands it to `onRestore` (the form sets its fields from it). While
 * `dirty`, it saves 400 ms after the last change; when `dirty` turns false
 * the draft is deleted. `clear()` after a successful save, `discard()` when
 * the user throws the changes away (the form then resets itself).
 */
export function useDraft<F>({
  form,
  id,
  baseUpdatedAt,
  fields,
  image,
  dirty,
  onRestore,
}: {
  form: DraftForm;
  id: string;
  /** The record's `updatedAt`, or null for a new record. */
  baseUpdatedAt: string | null;
  fields: F;
  image: PendingImage | null;
  dirty: boolean;
  onRestore: (draft: Draft<F>) => void;
}) {
  const [restored, setRestored] = useState<Draft<F> | null>(null);
  const [ready, setReady] = useState(false);
  const key = useRef<string | null>(null);
  const stopped = useRef(false);
  const restore = useRef(onRestore);
  useEffect(() => {
    restore.current = onRestore;
  });

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const userId = await currentUserId();
        if (!userId || !alive) return;
        key.current = draftKey(userId, form, id);
        const draft = await loadDraft<F>(key.current);
        if (!alive) return;
        if (draft) restore.current(draft);
        setRestored(draft);
      } catch {
        // No IndexedDB (private mode in some browsers): the form works without drafts.
      } finally {
        if (alive) setReady(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [form, id]);

  const snapshot = JSON.stringify(fields);
  const base = restored?.baseUpdatedAt ?? baseUpdatedAt;
  useEffect(() => {
    const k = key.current;
    if (!ready || !k || stopped.current) return;
    if (!dirty) {
      void deleteDraft(k).catch(() => {});
      return;
    }
    const timer = setTimeout(() => {
      if (stopped.current) return;
      const draft: Draft<F> = { savedAt: Date.now(), baseUpdatedAt: base, fields: JSON.parse(snapshot) as F, image };
      void saveDraft(k, draft).catch(() => {});
    }, 400);
    return () => clearTimeout(timer);
  }, [ready, dirty, snapshot, image, base]);

  const clear = useCallback(async () => {
    stopped.current = true;
    if (key.current) await deleteDraft(key.current).catch(() => {});
  }, []);

  const discard = useCallback(async () => {
    if (key.current) await deleteDraft(key.current).catch(() => {});
    setRestored(null);
  }, []);

  return { restored, ready, clear, discard };
}

/** True when the record was saved (by anyone) after the draft was started. */
export function isStale(draft: Draft<unknown> | null, updatedAt: string | null): boolean {
  if (!draft?.baseUpdatedAt || !updatedAt) return false;
  return Date.parse(updatedAt) > Date.parse(draft.baseUpdatedAt);
}
