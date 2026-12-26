"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { changePassword } from "@/app/(learner)/actions";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";

const inputClass =
  "w-full rounded-sm border border-outline bg-surface px-gutter-md py-gutter-xs text-body-md text-on-surface focus:border-primary focus:outline-none";
const secondaryButton =
  "rounded-full bg-surface-container px-gutter-md py-gutter-xs font-label text-label-lg text-on-surface hover:bg-surface-container-high";
const primaryButton =
  "rounded-full bg-primary px-gutter-md py-gutter-xs font-label text-label-lg text-on-primary hover:bg-on-primary-container disabled:opacity-60";

const EMPTY = { current: "", password: "", confirm: "" };
const FIELDS = [
  { key: "current", label: "Current Password", autoComplete: "current-password" },
  { key: "password", label: "New Password", autoComplete: "new-password" },
  { key: "confirm", label: "Confirm New Password", autoComplete: "new-password" },
] as const;

/**
 * Changes the password with the current one. `button` sits under "Edit
 * Profile" on the learner's profile; `row` is the admin profile's
 * "Security & Password" row.
 */
export function ChangePassword({ variant }: { variant: "button" | "row" }) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  function openDialog() {
    setValues(EMPTY);
    setError(null);
    setDone(false);
    setOpen(true);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const result = await changePassword(values);
      if (!result.ok) return setError(result.error);
      setValues(EMPTY);
      setDone(true);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {variant === "row" ? (
        <button
          type="button"
          onClick={openDialog}
          className="flex w-full items-center justify-between gap-gutter-md p-gutter-md text-left hover:bg-surface-container-low"
        >
          <span className="flex items-center gap-gutter-sm">
            <Icon name="lock" className="text-title-md text-on-surface-variant" />
            <span className="font-body text-body-md text-on-surface">Security &amp; Password</span>
          </span>
          <Icon name="chevron_right" className="text-title-md text-on-surface-variant" />
        </button>
      ) : (
        <button type="button" onClick={openDialog} className={`w-full ${secondaryButton}`}>
          Change Password
        </button>
      )}

      <Modal open={open} title="Change Password" onClose={() => setOpen(false)}>
        {done ? (
          <div className="flex flex-col gap-gutter-md">
            <p role="status" className="font-body text-body-md text-on-surface">
              Your password has been changed.
            </p>
            <p className="font-body text-body-sm text-on-surface-variant">Your other devices will be signed out.</p>
            <button type="button" onClick={() => setOpen(false)} className={`self-end ${primaryButton}`}>
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-gutter-md">
            {FIELDS.map(({ key, label, autoComplete }) => (
              <label key={key} className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-on-surface">{label}</span>
                <input
                  type="password"
                  autoComplete={autoComplete}
                  required
                  value={values[key]}
                  onChange={(event) => setValues((v) => ({ ...v, [key]: event.target.value }))}
                  className={inputClass}
                />
              </label>
            ))}
            <Link href="/auth/forgot" className="w-fit font-label text-label-md text-primary hover:underline">
              Forgot password?
            </Link>
            {error && (
              <p role="alert" className="font-body text-body-sm text-error">
                {error}
              </p>
            )}
            <div className="flex items-center justify-end gap-gutter-sm pt-gutter-xs">
              <button type="button" onClick={() => setOpen(false)} className={secondaryButton}>
                Cancel
              </button>
              <button type="submit" disabled={busy} className={primaryButton}>
                {busy ? "Saving…" : "Change Password"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
