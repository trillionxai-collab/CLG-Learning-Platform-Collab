"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { changePassword } from "@/app/(learner)/actions";
import { Field, FormButtons, FormDone, FormError, formClass } from "./form";

const EMPTY = { current: "", password: "", confirm: "" };
const FIELDS = [
  { key: "current", label: "Current password", autoComplete: "current-password" },
  { key: "password", label: "New password", autoComplete: "new-password" },
  { key: "confirm", label: "Confirm new password", autoComplete: "new-password" },
] as const;

/** Changes the password with the current one. `onClose` is given when the form is in a pop-up. */
export function PasswordForm({ onClose }: { onClose?: () => void }) {
  const [values, setValues] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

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

  if (done) {
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onClose?.();
        }}
        className={formClass}
      >
        <FormDone>
          Your password has been changed.
          <span className="block text-body-sm">Your other devices will be signed out.</span>
        </FormDone>
        {onClose && <FormButtons submit="Done" />}
      </form>
    );
  }

  return (
    <form onSubmit={submit} className={formClass}>
      {FIELDS.map(({ key, label, autoComplete }) => (
        <Field
          key={key}
          label={label}
          type="password"
          autoComplete={autoComplete}
          required
          value={values[key]}
          onChange={(event) => setValues((v) => ({ ...v, [key]: event.target.value }))}
        />
      ))}
      <Link
        href="/auth/forgot"
        className="w-fit font-label text-label-lg text-primary hover:underline in-[dialog]:text-label-md"
      >
        Forgot password?
      </Link>
      <FormError>{error}</FormError>
      <FormButtons
        submit={busy ? "Saving…" : "Change password"}
        disabled={busy}
        back={onClose && { label: "Cancel", onClick: onClose }}
      />
    </form>
  );
}
