"use client";

import Image from "next/image";
import { useState, type FormEvent } from "react";
import { setAvatar, updateProfile } from "@/app/(learner)/actions";
import { uploadFile } from "@/lib/storage";
import { Field, FormButtons, FormDone, FormError, formClass } from "./form";

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const AVATAR_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/** A file name that cannot collide: new path on every upload, so the CDN never serves a stale photo. */
function newAvatarName(extension: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return `${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}.${extension}`;
}

/** Photo and name; both are saved at once. */
export function EditNamePhoto({
  userId,
  fullName,
  email,
  avatarUrl,
}: {
  userId: string;
  fullName: string;
  /** Its first letter stands in for a missing photo and name. */
  email: string;
  avatarUrl: string | null;
}) {
  const [name, setName] = useState(fullName);
  const [photo, setPhoto] = useState<{ file: File; preview: string } | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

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
        const result = await setAvatar({ path });
        if (!result.ok) return setError(result.error);
        setPhoto(null); // saved: saving again must not upload it again
      }
      if (name.trim() !== fullName) {
        const result = await updateProfile({ fullName: name });
        if (!result.ok) return setError(result.error);
      }
      setSaved(true);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const src = photo?.preview ?? avatarUrl;
  const initial = (name || email).trim().charAt(0).toUpperCase() || "?";

  return (
    <form onSubmit={save} onChange={() => setSaved(false)} className={formClass}>
      <div className="flex items-center gap-gutter-md py-gutter-sm">
        <span className="relative flex h-18 w-18 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary text-[30px] text-on-primary">
          {src ? <Image src={src} alt="Your photo" fill unoptimized className="object-cover" /> : initial}
        </span>
        <label className="tap cursor-pointer rounded-full bg-surface-container px-gutter-md py-gutter-sm font-label text-label-lg text-on-surface hover:bg-surface-container-high has-focus-visible:outline-2 has-focus-visible:outline-primary">
          Change photo
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(event) => {
              choosePhoto(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </label>
      </div>
      <FormError>{photoError}</FormError>
      <Field
        label="Full name"
        type="text"
        autoComplete="name"
        value={name}
        required
        maxLength={100}
        onChange={(event) => setName(event.target.value)}
      />
      <FormError>{error}</FormError>
      {saved && <FormDone>Your changes are saved.</FormDone>}
      <FormButtons submit={busy ? "Saving…" : "Save"} disabled={busy || photoError !== null} />
    </form>
  );
}
