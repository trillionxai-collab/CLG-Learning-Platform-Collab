"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import { savePaymentSettings } from "@/app/admin/actions";
import { fieldClass, labelClass, primaryButton } from "@/components/admin/Field";
import { ToggleCard } from "@/components/admin/ToggleCard";

/**
 * The payment switch on the admin's Profile. Turning it off saves at once;
 * turning it on shows the fee, and payments start when that is saved. When a
 * save fails the switch goes back to what is stored.
 */
export function PaymentCard({
  enabled,
  feeRupees,
  keys,
}: {
  enabled: boolean;
  feeRupees: number;
  keys: "missing" | "test" | "live";
}) {
  const feeId = useId();
  const [on, setOn] = useState(enabled);
  const [fee, setFee] = useState(String(feeRupees));
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function save(next: { enabled: boolean; feeRupees: number }) {
    setNote("");
    setError("");
    startTransition(async () => {
      let problem = "";
      try {
        const result = await savePaymentSettings(next);
        if (!result.ok) problem = result.error;
      } catch {
        problem = "Something went wrong. Please try again.";
      }
      if (problem) {
        setError(problem);
        setOn(enabled);
      } else {
        setNote(next.enabled ? `Saved. New learners pay ₹${next.feeRupees.toLocaleString("en-IN")}.` : "Saved. Payments are off.");
      }
    });
  }

  function toggle(next: boolean) {
    setNote("");
    setError("");
    setOn(next);
    // The stored fee, not a half-typed one: switching off must always work.
    if (!next && enabled) save({ enabled: false, feeRupees });
    if (!next) setFee(String(feeRupees));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    save({ enabled: true, feeRupees: Number(fee) });
  }

  return (
    <ToggleCard
      label="Payments"
      description={on ? "New learners pay this once." : "Everyone gets all courses free."}
      checked={on}
      disabled={pending || (keys === "missing" && !on)}
      onChange={toggle}
    >
      {on && (
        <form onSubmit={submit} className="flex flex-wrap items-end gap-gutter-sm">
          <div className="flex w-40 flex-col gap-gutter-xs">
            <label htmlFor={feeId} className={labelClass}>
              Fee (₹)
            </label>
            <input
              id={feeId}
              type="number"
              inputMode="numeric"
              min={1}
              max={100000}
              step={1}
              required
              value={fee}
              disabled={pending}
              onChange={(event) => {
                setFee(event.target.value);
                setNote("");
              }}
              className={`${fieldClass} tabular-nums`}
            />
          </div>
          <button type="submit" disabled={pending} className={primaryButton}>
            {pending ? "Saving…" : "Save"}
          </button>
          {!enabled && (
            <p className="basis-full font-body text-body-sm text-on-surface-variant">Payments start when you save.</p>
          )}
        </form>
      )}
      {keys === "missing" && (
        <p className="font-body text-body-sm text-on-surface-variant">
          Add the Razorpay keys before turning payments on.
        </p>
      )}
      {keys === "test" && (
        <p className="font-body text-body-sm text-on-surface-variant">
          Razorpay is in test mode. No real money is collected.
        </p>
      )}
      <p role="status" className="font-body text-body-sm text-success empty:hidden">
        {note}
      </p>
      {error && (
        <p role="alert" className="font-body text-body-sm text-error">
          {error}
        </p>
      )}
    </ToggleCard>
  );
}
