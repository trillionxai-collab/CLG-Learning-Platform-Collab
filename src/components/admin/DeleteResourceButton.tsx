"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteResource } from "@/app/admin/actions";
import { secondaryButton } from "@/components/admin/Field";
import { Modal } from "@/components/ui/Modal";

/** Delete on the edit page: asks first, then removes the resource and its files and returns to the Resources tab. */
export function DeleteResourceButton({ id, title, disabled }: { id: string; title: string; disabled?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function confirm() {
    setError("");
    setPending(true);
    try {
      const result = await deleteResource(id);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.push("/admin/content?tab=resources");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="rounded-full border border-error px-gutter-lg py-gutter-sm font-label text-label-lg text-error hover:bg-error-container disabled:opacity-50"
      >
        Delete Resource
      </button>
      <Modal open={open} title="Delete this resource?" onClose={() => setOpen(false)}>
        <p className="font-body text-body-md text-on-surface-variant">
          {title} and its files will be deleted for good, and learners will no longer see it. This cannot be undone.
        </p>
        {error && (
          <p role="alert" className="font-body text-body-md text-error">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-gutter-sm">
          <button type="button" onClick={() => setOpen(false)} className={secondaryButton}>
            Cancel
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => void confirm()}
            className="rounded-full bg-error px-gutter-lg py-gutter-sm font-label text-label-lg text-on-error disabled:opacity-50"
          >
            Delete resource
          </button>
        </div>
      </Modal>
    </>
  );
}
