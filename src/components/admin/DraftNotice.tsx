"use client";

import { useEffect, useState } from "react";
import { hasDraft } from "@/components/admin/useDraft";
import type { DraftForm } from "@/lib/drafts";

const small =
  "rounded-full border border-outline-variant px-gutter-md py-gutter-xs font-label text-label-md text-on-surface hover:bg-surface-container";

/** "Unsaved changes from 10:42 were restored." with Discard. */
export function DraftNotice({ savedAt, stale, onDiscard }: { savedAt: number; stale: boolean; onDiscard: () => void }) {
  const time = new Date(savedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  return (
    <div
      role="status"
      className={`flex flex-wrap items-center justify-between gap-gutter-sm rounded-md px-gutter-md py-gutter-sm font-body text-body-sm ${
        stale ? "bg-error-container text-on-error-container" : "bg-primary-container text-on-primary-container"
      }`}
    >
      <span>
        {stale
          ? "This was changed by someone else after your draft. Discard to see the latest version."
          : `Unsaved changes from ${time} were restored.`}
      </span>
      <button type="button" onClick={onDiscard} className={`${small} bg-surface`}>
        Discard
      </button>
    </div>
  );
}

/** Asked when a form with changes is cancelled or closed. */
export function DiscardConfirm({ onKeep, onDiscard }: { onKeep: () => void; onDiscard: () => void }) {
  return (
    <div
      role="alertdialog"
      aria-label="Discard unsaved changes?"
      className="flex flex-wrap items-center justify-between gap-gutter-sm rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-gutter-sm"
    >
      <span className="font-title text-title-sm text-on-surface">Discard unsaved changes?</span>
      <div className="flex gap-gutter-xs">
        <button type="button" onClick={onKeep} className={small}>
          Keep editing
        </button>
        <button
          type="button"
          onClick={onDiscard}
          className="rounded-full bg-error px-gutter-md py-gutter-xs font-label text-label-md text-on-error"
        >
          Discard
        </button>
      </div>
    </div>
  );
}

/** A small "Unsaved changes" chip when this browser holds a draft for the form. */
export function DraftChip({ form, id }: { form: DraftForm; id: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let alive = true;
    hasDraft(form, id)
      .then((has) => alive && setShow(has))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [form, id]);
  if (!show) return null;
  return (
    <span className="rounded-full bg-primary-container px-gutter-xs py-0.5 font-label text-label-sm text-on-primary-container">
      Unsaved changes
    </span>
  );
}
