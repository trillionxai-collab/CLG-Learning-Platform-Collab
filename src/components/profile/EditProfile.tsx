"use client";

import Image from "next/image";
import { useState, type FormEvent } from "react";
import { setAvatar, startEmailChange, updateProfile, verifyEmailChange } from "@/app/(learner)/actions";
import { Modal } from "@/components/ui/Modal";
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

type Step = "edit" | "verify";

/**
 * "Edit Profile" button and dialog (Stitch 6): photo, name and email. Name and
 * photo save at once. A new email then moves on to a second step that asks
 * for the code sent to each address.
 */
export function EditProfile({
  userId,
  fullName,
  email,
  avatarUrl,
}: {
  userId: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("edit");
  const [name, setName] = useState(fullName);
  const [newEmail, setNewEmail] = useState(email);
  const [photo, setPhoto] = useState<{ file: File; preview: string } | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState({ current: "", next: "" });
  const [confirmed, setConfirmed] = useState<string[]>([]);

  function openDialog() {
    setName(fullName);
    setNewEmail(email);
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

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || photoError) return;
    setError(null);
    setBusy(true);
    try {
      if (photo) {
        const path = `${userId}/${newAvatarName(AVATAR_TYPES[photo.file.type])}`;
        await uploadFile("avatars", path, photo.file);
        const saved = await setAvatar({ path });
        if (!saved.ok) return setError(saved.error);
      }
      if (name.trim() !== fullName) {
        const saved = await updateProfile({ fullName: name });
        if (!saved.ok) return setError(saved.error);
      }
      if (newEmail.trim().toLowerCase() !== email.toLowerCase()) {
        const started = await startEmailChange({ newEmail });
        if (!started.ok) return setError(started.error);
        setStep("verify");
        return;
      }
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

  return (
    <>
      <button type="button" onClick={openDialog} className={`w-full ${secondaryButton}`}>
        Edit Profile
      </button>

      <Modal open={open} title="Edit Profile" onClose={() => setOpen(false)}>
        {step === "edit" ? (
          <form onSubmit={save} className="flex flex-col gap-gutter-md">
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
                Changing your email sends a code to your old and new address.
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
