"use client";

import { useState, useTransition, type FormEvent } from "react";
import { completeSignup } from "../../actions";
import {
  AuthCard,
  AuthHeader,
  BackToSignIn,
  FormError,
  PasswordInput,
  PrimaryButton,
  SuccessBanner,
  inputClass,
  labelClass,
  passwordProblem,
} from "@/components/auth/ui";

export function CompleteForm({ phone }: { phone: string | null }) {
  const [fullName, setFullName] = useState("");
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
      // On success the action redirects to Discover.
      const result = await completeSignup({ fullName, password });
      if (!result.ok) setError(result.error);
    });
  }

  return (
    <>
      <AuthCard>
        <AuthHeader
          icon="lock"
          step="Step 3 of 3 • Account Details"
          title="Complete your account"
          subtitle={
            phone ? `Add your name and password for ${phone}.` : "Add your name and password."
          }
        />

        <SuccessBanner>Email verified</SuccessBanner>

        <form onSubmit={submit} className="flex flex-col gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="signup-name" className={labelClass}>
              Full Name
            </label>
            <input
              id="signup-name"
              type="text"
              autoComplete="name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Anjali Sharma"
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="create-pw" className={labelClass}>
              Create Password
            </label>
            <PasswordInput
              id="create-pw"
              autoComplete="new-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
            />
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="confirm-pw" className={labelClass}>
              Confirm Password
            </label>
            <PasswordInput
              id="confirm-pw"
              autoComplete="new-password"
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Re-enter password"
            />
          </div>

          <FormError message={error} />

          <PrimaryButton type="submit" disabled={pending} className="mt-gutter-xs">
            Create Free Account
          </PrimaryButton>
        </form>
      </AuthCard>
      <BackToSignIn />
    </>
  );
}
