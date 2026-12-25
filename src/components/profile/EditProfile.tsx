"use client";

import Image from "next/image";
import { useState, type FormEvent } from "react";
import {
  setAvatar,
  startEmailChange,
  startPhoneChange,
  updateProfile,
  verifyEmailChange,
  verifyPhoneChange,
} from "@/app/(learner)/actions";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { formatIndianMobile, normalizeIndianMobile } from "@/lib/phone";
import { uploadFile } from "@/lib/storage";

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const AVATAR_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const inputClass =
  "w-full rounded-sm border border-outline bg-surface px-gutter-md py-gutter-xs text-body-md text-on-surface focus:border-primary focus:outline-none";
const secondaryButton =
  "rounded-full bg-surface-container px-gutter-md py-gutter-xs font-label text-label-lg text-on-surface hover:bg-surface-container-high";
const primaryButton =
  "rounded-full bg-primary px-gutter-md py-gutter-xs font-label text-label-lg text-on-primary hover:bg-on-primary-container disabled:opacity-60";

/** A file name that cannot collide: new path on every upload, so the CDN never serves a stale photo. */
function newAvatarName(extension: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return `${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}.${extension}`;
}

type Step = "edit" | "phone" | "verify";

const INVALID_PHONE = "Enter a valid 10-digit Indian mobile number.";

/** `+919876543210` as typed in the field: `98765 43210`. */
const typedMobile = (e164: string | null) => (e164 ? formatIndianMobile(e164).replace(/^\+91 /, "") : "");

/**
 * "Edit Profile" button and dialog (Stitch 6): photo, name, mobile and email.
 * Name and photo save at once. A new mobile moves on to a step that asks for
 * the code sent to it on WhatsApp; a new email then to a step that asks for
 * the code sent to each address.
 *
 * `contactOnly` is the admin profile's version: a settings row that changes
 * only the mobile and email, with the same checks.
 */
export function EditProfile({
  userId,
  fullName,
  email,
  emailVerified,
  phone,
  avatarUrl,
  contactOnly = false,
}: {
  userId: string;
  fullName: string;
  email: string;
  /** An unverified email can be changed at once, with no code. */
  emailVerified: boolean;
  /** E.164, or null when there is none. */
  phone: string | null;
  avatarUrl: string | null;
  contactOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("edit");
  const [name, setName] = useState(fullName);
  const [newEmail, setNewEmail] = useState(email);
  const [mobile, setMobile] = useState(typedMobile(phone));
  const [phoneCode, setPhoneCode] = useState("");
  const [password, setPassword] = useState("");
  const [photo, setPhoto] = useState<{ file: File; preview: string } | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState({ current: "", next: "" });
  const [confirmed, setConfirmed] = useState<string[]>([]);

  function openDialog() {
    setName(fullName);
    setNewEmail(email);
    setMobile(typedMobile(phone));
    setPhoneCode("");
    setPassword("");
    setPhoto(null);
    setPhotoError(null);
    setError(null);
    setCodes({ current: "", next: "" });
    setConfirmed([]);
    setStep("edit");
    setOpen(true);
  }

  function choosePhoto(file: File | undefined) {
    setPhotoError(null);
    if (!file) return;
    if (!AVATAR_TYPES[file.type]) return setPhotoError("Use a JPG, PNG or WebP image");
    if (file.size > MAX_AVATAR_BYTES) return setPhotoError("Image must be 2 MB or smaller");
    setPhoto({ file, preview: URL.createObjectURL(file) });
  }

  const emailChanged = () => newEmail.trim().toLowerCase() !== email.toLowerCase();
  const newPhone = () => normalizeIndianMobile(mobile);
  /** The typed mobile differs from the saved one: the password shows. */
  const mobileChanging = mobile.replace(/\s/g, "") !== typedMobile(phone).replace(/\s/g, "");

  /** Sends the email codes and moves to that step. */
  async function beginEmailChange() {
    const started = await startEmailChange({ newEmail });
    if (!started.ok) return setError(started.error);
    // An unverified email is changed at once: no codes to enter.
    if (started.complete) return setOpen(false);
    setStep("verify");
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || photoError) return;
    setError(null);
    // A mobile can be changed but not removed.
    const target = newPhone();
    if (!target && (mobile.trim() || phone)) return setError(INVALID_PHONE);
    setBusy(true);
    try {
      if (photo) {
        const path = `${userId}/${newAvatarName(AVATAR_TYPES[photo.file.type])}`;
        await uploadFile("avatars", path, photo.file);
        const saved = await setAvatar({ path });
        if (!saved.ok) return setError(saved.error);
        setPhoto(null); // saved: "Back" from the code step must not upload it again
      }
      if (name.trim() !== fullName) {
        const saved = await updateProfile({ fullName: name });
        if (!saved.ok) return setError(saved.error);
      }
      if (target && target !== phone) {
        const started = await startPhoneChange({ phone: target, password });
        if (!started.ok) return setError(started.error);
        setStep("phone");
        return;
      }
      if (emailChanged()) return await beginEmailChange();
      setOpen(false);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmPhone(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const result = await verifyPhoneChange({ code: phoneCode });
      if (!result.ok) return setError(result.error);
      if (emailChanged()) return await beginEmailChange();
      setOpen(false);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmEmail(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const target = newEmail.trim().toLowerCase();
      // Each address has its own code. Already-confirmed codes are not sent
      // again (they are single use), and we stop once the change has gone
      // through: the local stack finishes after the first code.
      for (const [address, token] of [
        [email, codes.current],
        [target, codes.next],
      ] as const) {
        if (confirmed.includes(address)) continue;
        const result = await verifyEmailChange({ email: address, token });
        if (!result.ok) return setError(result.error);
        if (result.complete) return setOpen(false);
        setConfirmed((done) => [...done, address]);
      }
      setError("Something went wrong. Please try again.");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const previewSrc = photo?.preview ?? avatarUrl;
  const initial = (name || email).trim().charAt(0).toUpperCase() || "?";
  const title = contactOnly ? "Email & Mobile" : "Edit Profile";

  return (
    <>
      {contactOnly ? (
        <button
          type="button"
          onClick={openDialog}
          className="flex w-full items-center justify-between gap-gutter-md p-gutter-md text-left hover:bg-surface-container-low"
        >
          <span className="flex items-center gap-gutter-sm">
            <Icon name="mail" className="text-title-md text-on-surface-variant" />
            <span className="font-body text-body-md text-on-surface">{title}</span>
          </span>
          <Icon name="chevron_right" className="text-title-md text-on-surface-variant" />
        </button>
      ) : (
        <button type="button" onClick={openDialog} className={`w-full ${secondaryButton}`}>
          {title}
        </button>
      )}

      <Modal open={open} title={title} onClose={() => setOpen(false)}>
        {step === "edit" ? (
          <form onSubmit={save} className="flex flex-col gap-gutter-md">
            {!contactOnly && (
              <>
                <div className="flex items-center gap-gutter-md">
                  <span className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary text-on-primary">
                    {previewSrc ? (
                      <Image src={previewSrc} alt="Profile preview" fill unoptimized className="object-cover" />
                    ) : (
                      <span className="font-title text-title-md">{initial}</span>
                    )}
                  </span>
                  <div className="flex min-w-0 flex-col gap-gutter-xs">
                    <span className="font-label text-label-md text-on-surface">
                      Profile Photo <span className="font-normal text-on-surface-variant">(Optional)</span>
                    </span>
                    <label className="w-fit cursor-pointer rounded-full bg-surface-container px-gutter-sm py-1 font-label text-label-sm text-on-surface hover:bg-surface-container-high">
                      Upload
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        aria-label="Upload photo"
                        className="sr-only"
                        onChange={(event) => {
                          choosePhoto(event.target.files?.[0]);
                          event.target.value = "";
                        }}
                      />
                    </label>
                  </div>
                </div>
                {photoError && (
                  <p role="alert" className="font-body text-body-sm text-error">
                    {photoError}
                  </p>
                )}

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-on-surface">Full Name</span>
                  <input
                    type="text"
                    value={name}
                    required
                    maxLength={100}
                    onChange={(event) => setName(event.target.value)}
                    className={inputClass}
                  />
                </label>
              </>
            )}
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-on-surface">Mobile Number</span>
              <input
                type="tel"
                inputMode="tel"
                autoComplete="tel-national"
                placeholder="98765 43210"
                value={mobile}
                onChange={(event) => setMobile(event.target.value)}
                className={inputClass}
              />
              <span className="font-body text-body-sm text-on-surface-variant">
                Changing your mobile sends a code to the new number on WhatsApp.
              </span>
            </label>
            {mobileChanging && (
              <>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-on-surface">Current Password</span>
                  <input
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className={inputClass}
                  />
                  <span className="font-body text-body-sm text-on-surface-variant">
                    Needed to change your mobile number.
                  </span>
                </label>
              </>
            )}
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-on-surface">Email</span>
              <input
                type="email"
                value={newEmail}
                required
                onChange={(event) => setNewEmail(event.target.value)}
                className={inputClass}
              />
              <span className="font-body text-body-sm text-on-surface-variant">
                {emailVerified
                  ? "Changing your email sends a code to your old and new address."
                  : "Your email isn't verified yet, so it changes straight away. You can verify it from your profile."}
              </span>
            </label>

            {error && (
              <p role="alert" className="font-body text-body-sm text-error">
                {error}
              </p>
            )}
            <div className="flex items-center justify-end gap-gutter-sm pt-gutter-xs">
              <button type="button" onClick={() => setOpen(false)} className={secondaryButton}>
                Cancel
              </button>
              <button type="submit" disabled={busy || photoError !== null} className={primaryButton}>
                {busy ? "Saving…" : "Save Changes"}
              </button>
            </div>
          </form>
        ) : step === "phone" ? (
          <form onSubmit={confirmPhone} className="flex flex-col gap-gutter-md">
            <h3 className="font-title text-title-md text-on-surface">Confirm your new mobile</h3>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-on-surface">
                Code sent on WhatsApp to {formatIndianMobile(newPhone() ?? "")}
              </span>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{4}"
                maxLength={4}
                required
                value={phoneCode}
                onChange={(event) => setPhoneCode(event.target.value.replace(/\D/g, ""))}
                className={`${inputClass} font-mono tracking-widest`}
              />
            </label>
            {error && (
              <p role="alert" className="font-body text-body-sm text-error">
                {error}
              </p>
            )}
            <p className="font-body text-body-sm text-on-surface-variant">
              No code? Go back and save again to get a new one.
            </p>
            <div className="flex items-center justify-end gap-gutter-sm pt-gutter-xs">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setPhoneCode("");
                  setStep("edit");
                }}
                className={secondaryButton}
              >
                Back
              </button>
              <button type="submit" disabled={busy} className={primaryButton}>
                {busy ? "Checking…" : "Confirm Mobile"}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={confirmEmail} className="flex flex-col gap-gutter-md">
            <h3 className="font-title text-title-md text-on-surface">Confirm your new email</h3>
            <p className="font-body text-body-md text-on-surface-variant">
              We emailed a 6-digit code to each address. Enter both to finish changing your email.
            </p>
            {(
              [
                { address: email, key: "current" },
                { address: newEmail.trim().toLowerCase(), key: "next" },
              ] as const
            ).map(({ address, key }) => (
              <label key={key} className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-on-surface">Code sent to {address}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={codes[key]}
                  onChange={(event) => setCodes((c) => ({ ...c, [key]: event.target.value.replace(/\D/g, "") }))}
                  className={`${inputClass} font-mono tracking-widest`}
                />
              </label>
            ))}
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
                {busy ? "Checking…" : "Confirm Email"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
