"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import {
  startEmailChange,
  startEmailRecovery,
  startPhoneChange,
  verifyEmailChange,
  verifyEmailRecovery,
  verifyPhoneChange,
} from "@/app/(learner)/actions";
import { TurnstileField, useCaptcha } from "@/components/auth/TurnstileField";
import { formatIndianMobile, normalizeIndianMobile } from "@/lib/phone";
import { CodeField, Field, FormButtons, FormDone, FormError, formClass, WhatsAppCodeField } from "./form";

type Step = "edit" | "phone" | "verify" | "recover" | "recover-code";
type Result = { ok: true } | { ok: false; error: string };

const INVALID_PHONE = "Enter a valid 10-digit Indian mobile number.";
const GENERIC = "Something went wrong. Please try again.";
const NO_CODES = { phone: "", current: "", next: "" };

/** `+919876543210` as typed in the field: `98765 43210`. */
const typedMobile = (e164: string | null) => (e164 ? formatIndianMobile(e164).replace(/^\+91 /, "") : "");

/**
 * Mobile and email. A new mobile moves on to a step that asks for the code
 * sent to it on WhatsApp; a new email then to a step that asks for the code
 * sent to each address. Someone who can't open their old email, or never
 * verified it, proves it is them with a WhatsApp code instead.
 *
 * `onClose` is given when the form is in a pop-up: it is called when
 * everything is saved, and by Cancel. On a page of its own the form stays and
 * says so.
 */
export function ContactForm({
  email,
  emailVerified,
  phone,
  onClose,
}: {
  email: string;
  /** An unverified email is changed with a WhatsApp code, not emailed ones. */
  emailVerified: boolean;
  /** E.164, or null when there is none. */
  phone: string | null;
  onClose?: () => void;
}) {
  const [step, setStep] = useState<Step>("edit");
  const [newEmail, setNewEmail] = useState(email);
  const [mobile, setMobile] = useState(typedMobile(phone));
  const [password, setPassword] = useState("");
  const [recoveryEmail, setRecoveryEmail] = useState("");
  const [codes, setCodes] = useState(NO_CODES);
  const [confirmed, setConfirmed] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const captcha = useCaptcha();

  const target = newEmail.trim().toLowerCase();
  const emailChanged = target !== email.toLowerCase();
  const newPhone = normalizeIndianMobile(mobile);
  /** The typed mobile differs from the saved one: the password shows. */
  const mobileChanging = mobile.replace(/\s/g, "") !== typedMobile(phone).replace(/\s/g, "");
  /** Recovery needs a verified email to be locked out of, and a mobile to prove it with. */
  const canRecover = emailVerified && phone !== null;

  function go(next: Step) {
    setError(null);
    setCodes(NO_CODES);
    setConfirmed([]);
    setStep(next);
  }

  /** Everything went through; the page's own data is fresh by now. */
  function finish(savedEmail: string) {
    if (onClose) return onClose();
    setNewEmail(savedEmail);
    if (newPhone) setMobile(typedMobile(newPhone));
    setPassword("");
    setSaved(true);
    go("edit");
  }

  /** Runs one step's request: shows its error, or calls `done`. */
  async function submit(event: FormEvent, request: () => Promise<Result>, done: () => void | Promise<void>) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const result = await request();
      if (!result.ok) return setError(result.error);
      await done();
    } catch {
      setError(GENERIC);
    } finally {
      setBusy(false);
    }
  }

  /** The mobile is dealt with: on to the email when that changes too. */
  async function continueWithEmail() {
    if (!emailChanged) return finish(email);
    // Codes emailed to both addresses, or one on WhatsApp for an unverified email.
    const started = await (emailVerified ? startEmailChange : startEmailRecovery)({ newEmail });
    if (!started.ok) {
      go("edit"); // a new mobile is already saved: only the email is left to correct
      return setError(started.error);
    }
    go(emailVerified ? "verify" : "recover-code");
  }

  function save(event: FormEvent) {
    setSaved(false);
    // A mobile can be changed but not removed.
    if (!newPhone && (mobile.trim() || phone)) {
      event.preventDefault();
      return setError(INVALID_PHONE);
    }
    const phoneChanged = newPhone !== null && newPhone !== phone;
    void submit(
      event,
      async () => {
        if (!phoneChanged) return { ok: true };
        const started = await startPhoneChange({ phone: newPhone, password, captchaToken: captcha.token });
        captcha.reset();
        return started;
      },
      () => (phoneChanged ? go("phone") : continueWithEmail()),
    );
  }

  /**
   * Each address has its own code. Already-confirmed codes are not sent again
   * (they are single use), and we stop once the change has gone through: the
   * local stack finishes after the first code.
   */
  async function confirmEmail(): Promise<Result> {
    for (const [address, token] of [
      [email, codes.current],
      [target, codes.next],
    ]) {
      if (confirmed.includes(address)) continue;
      const result = await verifyEmailChange({ email: address, token });
      if (!result.ok || result.complete) return result;
      setConfirmed((done) => [...done, address]);
    }
    return { ok: false, error: GENERIC };
  }

  const recoveryLink = canRecover && (
    <button
      type="button"
      onClick={() => {
        setRecoveryEmail(emailChanged ? newEmail.trim() : "");
        go("recover");
      }}
      className="w-fit font-label text-label-lg text-primary hover:underline in-[dialog]:text-label-md"
    >
      I can&apos;t access my old email
    </button>
  );

  if (step === "phone") {
    return (
      <form
        onSubmit={(event) => submit(event, () => verifyPhoneChange({ code: codes.phone }), continueWithEmail)}
        className={formClass}
      >
        <StepTitle>Confirm your new mobile</StepTitle>
        <WhatsAppCodeField
          to={newPhone ?? ""}
          value={codes.phone}
          onChange={(code) => setCodes((c) => ({ ...c, phone: code }))}
        />
        <FormError>{error}</FormError>
        <Note>No code? Go back and save again to get a new one.</Note>
        <FormButtons
          submit={busy ? "Checking…" : "Confirm mobile"}
          disabled={busy}
          back={{ label: "Back", onClick: () => go("edit") }}
        />
      </form>
    );
  }

  if (step === "verify") {
    return (
      <form onSubmit={(event) => submit(event, confirmEmail, () => finish(target))} className={formClass}>
        <StepTitle>Confirm your new email</StepTitle>
        <p className="font-body text-body-md text-on-surface-variant">
          We emailed a 6-digit code to each address. Enter both to finish changing your email.
        </p>
        <CodeField
          label={`Code sent to ${email}`}
          digits={6}
          value={codes.current}
          onChange={(code) => setCodes((c) => ({ ...c, current: code }))}
        />
        <CodeField
          label={`Code sent to ${target}`}
          digits={6}
          value={codes.next}
          onChange={(code) => setCodes((c) => ({ ...c, next: code }))}
        />
        {recoveryLink}
        <FormError>{error}</FormError>
        <FormButtons
          submit={busy ? "Checking…" : "Confirm email"}
          disabled={busy}
          back={onClose ? { label: "Cancel", onClick: onClose } : { label: "Back", onClick: () => go("edit") }}
        />
      </form>
    );
  }

  if (step === "recover") {
    return (
      <form
        onSubmit={(event) =>
          submit(
            event,
            () => startEmailRecovery({ newEmail: recoveryEmail }),
            () => go("recover-code"),
          )
        }
        className={formClass}
      >
        <StepTitle>Change your email without the old one</StepTitle>
        <p className="font-body text-body-md text-on-surface-variant">
          We&apos;ll send a code on WhatsApp to your mobile, {formatIndianMobile(phone ?? "")}. Your new email starts as
          unverified, and you can verify it afterwards.
        </p>
        <Field
          label="New email"
          type="email"
          autoComplete="email"
          required
          value={recoveryEmail}
          onChange={(event) => setRecoveryEmail(event.target.value)}
        />
        <FormError>{error}</FormError>
        <FormButtons
          submit={busy ? "Sending…" : "Send WhatsApp code"}
          disabled={busy}
          back={{ label: "Back", onClick: () => go("edit") }}
        />
      </form>
    );
  }

  if (step === "recover-code") {
    const proven = emailVerified ? recoveryEmail.trim().toLowerCase() : target;
    return (
      <form
        onSubmit={(event) =>
          submit(
            event,
            () => verifyEmailRecovery({ code: codes.phone }),
            () => finish(proven),
          )
        }
        className={formClass}
      >
        <StepTitle>Confirm it&apos;s you</StepTitle>
        <WhatsAppCodeField
          to={phone ?? ""}
          value={codes.phone}
          onChange={(code) => setCodes((c) => ({ ...c, phone: code }))}
        />
        <FormError>{error}</FormError>
        <Note>No code? Go back and send it again.</Note>
        <FormButtons
          submit={busy ? "Checking…" : "Change email"}
          disabled={busy}
          back={{ label: "Back", onClick: () => go(emailVerified ? "recover" : "edit") }}
        />
      </form>
    );
  }

  return (
    <form onSubmit={save} onChange={() => setSaved(false)} className={formClass}>
      <Field
        label="Mobile number"
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        placeholder="98765 43210"
        value={mobile}
        onChange={(event) => setMobile(event.target.value)}
        hint="Changing it needs your password and a WhatsApp code to the new number."
      />
      {mobileChanging && (
        <>
          <Field
            label="Current password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            hint="Needed to change your mobile number."
          />
          <TurnstileField {...captcha.field} />
        </>
      )}
      <Field
        label="Email"
        type="email"
        autoComplete="email"
        required
        value={newEmail}
        onChange={(event) => setNewEmail(event.target.value)}
        tag={!onClose && <VerifiedTag verified={emailVerified} />}
        hint={
          emailVerified
            ? "Changing it sends a code to your old and new address."
            : "Changing it sends a code to your mobile on WhatsApp."
        }
      />
      {recoveryLink}
      <FormError>{error}</FormError>
      {saved && <FormDone>Your changes are saved.</FormDone>}
      <FormButtons
        submit={busy ? "Saving…" : onClose ? "Save Changes" : "Save"}
        disabled={busy || (mobileChanging && !captcha.ready)}
        back={onClose && { label: "Cancel", onClick: onClose }}
      />
    </form>
  );
}

function StepTitle({ children }: { children: ReactNode }) {
  return <h3 className="font-title text-title-md text-on-surface">{children}</h3>;
}

function Note({ children }: { children: ReactNode }) {
  return <p className="font-body text-body-sm text-on-surface-variant">{children}</p>;
}

function VerifiedTag({ verified }: { verified: boolean }) {
  return (
    <span
      className={`rounded-full px-gutter-sm py-0.5 font-label text-label-sm ${
        verified ? "bg-success-container text-on-success-container" : "bg-surface-container text-on-surface-variant"
      }`}
    >
      {verified ? "Verified" : "Unverified"}
    </span>
  );
}
