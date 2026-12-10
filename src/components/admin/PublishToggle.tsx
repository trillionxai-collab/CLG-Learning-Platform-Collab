"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setPublished } from "@/app/admin/actions";

/**
 * The Publish switch on a library row. Publishing a video needs Cloudinary to
 * have finished processing it; the reason it was refused shows under the switch.
 */
export function PublishToggle({
  kind,
  id,
  title,
  status,
}: {
  kind: "lesson" | "course" | "resource";
  id: string;
  title: string;
  status: "draft" | "published";
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const on = status === "published";

  function toggle() {
    setError("");
    startTransition(async () => {
      try {
        const result = await setPublished({ kind, id, status: on ? "draft" : "published" });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        router.refresh();
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  }

  return (
    <div className="flex flex-col items-start gap-gutter-xs">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={`Publish ${title}`}
        disabled={pending}
        onClick={toggle}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-state-change ease-state-change disabled:opacity-60 ${
          on ? "bg-primary" : "bg-surface-container-high"
        }`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-[left] duration-state-change ease-state-change ${
            on ? "left-[22px]" : "left-0.5"
          }`}
        />
      </button>
      {error && (
        <p role="alert" className="max-w-40 font-body text-body-sm text-error">
          {error}
        </p>
      )}
    </div>
  );
}
