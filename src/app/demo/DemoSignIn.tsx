"use client";

import { useState, useTransition } from "react";
import { Field, PasswordField, pillClass, SubmitButton } from "@/components/auth/pill";
import { demoSignIn } from "./actions";

export function DemoSignIn() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        setError(null);
        startTransition(async () => {
          const result = await demoSignIn(username, password);
          if (result?.error) setError(result.error);
        });
      }}
    >
      <Field htmlFor="demo-username" icon="person" label="Username">
        <input
          id="demo-username"
          required
          autoComplete="off"
          autoCapitalize="none"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Demo username"
          className={pillClass}
        />
      </Field>
      <Field htmlFor="demo-password" icon="lock" label="Password">
        <PasswordField
          id="demo-password"
          required
          autoComplete="off"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Demo password"
        />
      </Field>
      {error && (
        <p role="alert" className="text-[13px] font-medium text-error">
          {error}
        </p>
      )}
      <SubmitButton pending={pending}>{pending ? "Signing in…" : "Sign In"}</SubmitButton>
    </form>
  );
}
