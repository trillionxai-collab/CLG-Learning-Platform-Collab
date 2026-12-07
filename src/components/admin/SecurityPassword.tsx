"use client";

import { useState, useTransition, type FormEvent } from "react";
import { setNewPassword } from "@/app/(auth)/actions";
import { FormError, PasswordInput, PrimaryButton, labelClass, passwordProblem } from "@/components/auth/ui";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";

/**
 * "Security & Password" row. Opens the same new-password form as the forgot
 * flow and calls the same `setNewPassword` action, which signs the admin out
 * and sends them to sign-in.
 */
export function SecurityPassword() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center justify-between gap-gutter-md p-gutter-md text-left hover:bg-surface-container-low"
      >
        <span className="flex items-center gap-gutter-sm">
          <Icon name="lock" className="text-title-md text-on-surface-variant" />
          <span className="font-body text-body-md text-on-surface">Security &amp; Password</span>
        </span>
        <Icon name="chevron_right" className="text-title-md text-on-surface-variant" />
      </button>
      <Modal open={open} title="Security & Password" onClose={() => setOpen(false)}>
        <PasswordForm />
      </Modal>
    </>
  );
}

function PasswordForm() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent) {
    event.preventDefault();
    const problem = passwordProblem(password, confirm);
    if (problem) return setError(problem);
    setError(null);
    startTransition(async () => {
      // On success the action signs out and redirects to sign-in.
      const result = await setNewPassword({ password, confirm });
      if (!result.ok) setError(result.error);
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-gutter-md">
      <p className="font-body text-body-sm text-on-surface-variant">
        You will be signed out and asked to sign in with the new password.
      </p>
      <div className="flex flex-col gap-gutter-xs">
        <label htmlFor="admin-new-pw" className={labelClass}>
          New Password
        </label>
        <PasswordInput
          id="admin-new-pw"
          autoComplete="new-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="At least 8 characters"
        />
      </div>
      <div className="flex flex-col gap-gutter-xs">
        <label htmlFor="admin-confirm-pw" className={labelClass}>
          Confirm New Password
        </label>
        <PasswordInput
          id="admin-confirm-pw"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder="Re-enter new password"
        />
      </div>
      <FormError message={error} />
      <PrimaryButton type="submit" disabled={pending}>
        Update Password
      </PrimaryButton>
    </form>
  );
}
