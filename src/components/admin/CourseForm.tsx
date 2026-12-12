"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { saveCourse } from "@/app/admin/actions";
import { Field, fieldClass, primaryButton, secondaryButton } from "@/components/admin/Field";
import { DiscardConfirm, DraftChip, DraftNotice } from "@/components/admin/DraftNotice";
import { ImagePicker } from "@/components/admin/ImagePicker";
import { isStale, useDraft } from "@/components/admin/useDraft";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import type { PendingImage, PickedImage } from "@/lib/image-crop";
import { saveWithImage } from "@/lib/thumbnail-upload";

export type CourseFormValues = {
  id: string;
  title: string;
  description: string;
  topic: string;
  status: "draft" | "published";
  thumbnail: PickedImage | null;
  updatedAt: string;
};

type Fields = { title: string; description: string; topic: string };

function Form({
  course,
  onDone,
  closeGuardRef,
}: {
  course?: CourseFormValues;
  onDone: () => void;
  /** Set to this form's close request, so the dialog's X, Escape and backdrop ask first too. */
  closeGuardRef: React.RefObject<(() => void) | null>;
}) {
  const router = useRouter();
  const server: Fields = {
    title: course?.title ?? "",
    description: course?.description ?? "",
    topic: course?.topic ?? "",
  };
  const [title, setTitle] = useState(server.title);
  const [description, setDescription] = useState(server.description);
  const [topic, setTopic] = useState(server.topic);
  const [image, setImage] = useState<PendingImage | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const fields: Fields = { title, description, topic };
  const canPublish = course?.status !== "published";
  const dirty = image !== null || JSON.stringify(fields) !== JSON.stringify(server);
  const draft = useDraft<Fields>({
    form: "course",
    id: course?.id ?? "new",
    baseUpdatedAt: course?.updatedAt ?? null,
    fields,
    image,
    dirty,
    onRestore: ({ fields: f, image: i }) => {
      setTitle(f.title);
      setDescription(f.description);
      setTopic(f.topic);
      setImage(i);
    },
  });

  function reset() {
    setTitle(server.title);
    setDescription(server.description);
    setTopic(server.topic);
    setImage(null);
  }

  function requestClose() {
    if (dirty) setConfirming(true);
    else onDone();
  }
  useEffect(() => {
    closeGuardRef.current = requestClose;
  });

  /** Saves the details; `publish` also makes the course Published. Otherwise its status stays (a new one starts Unpublished). */
  async function submit(publish: boolean) {
    setError("");
    setSaving(true);
    try {
      const result = await saveWithImage(image, course?.id ?? "standalone", (thumbnail) =>
        saveCourse({ id: course?.id, title, description, topic, thumbnail, ...(publish ? { status: "published" } : {}) }),
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      await draft.clear();
      onDone();
      // A new course goes straight to its videos; an edited one refreshes in place.
      if (course) router.refresh();
      else router.push(`/admin/content/courses/${result.id}`);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-gutter-md"
      onSubmit={(event) => {
        event.preventDefault();
        void submit(false);
      }}
    >
      {draft.restored && (
        <DraftNotice
          savedAt={draft.restored.savedAt}
          stale={isStale(draft.restored, course?.updatedAt ?? null)}
          onDiscard={() => {
            void draft.discard();
            reset();
          }}
        />
      )}
      <Field label="Title" htmlFor="course-title">
        <input
          id="course-title"
          required
          maxLength={120}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className={fieldClass}
        />
      </Field>
      <Field label="Description" htmlFor="course-description">
        <textarea
          id="course-description"
          rows={3}
          maxLength={2000}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          className={fieldClass}
        />
      </Field>
      <Field label="Topic" htmlFor="course-topic">
        <input
          id="course-topic"
          required
          maxLength={60}
          placeholder="e.g. Emotional Wellness"
          value={topic}
          onChange={(event) => setTopic(event.target.value)}
          className={fieldClass}
        />
      </Field>
      <ImagePicker label="Thumbnail" current={course?.thumbnail ?? null} pending={image} onChange={setImage} />
      {error && (
        <p role="alert" className="font-body text-body-md text-error">
          {error}
        </p>
      )}
      {confirming && (
        <DiscardConfirm
          onKeep={() => setConfirming(false)}
          onDiscard={() => {
            void draft.discard().then(onDone);
          }}
        />
      )}
      <div className="flex flex-wrap justify-end gap-gutter-sm">
        <button type="button" onClick={requestClose} className={secondaryButton}>
          Cancel
        </button>
        <button type="submit" disabled={saving} className={canPublish ? secondaryButton : primaryButton}>
          {saving ? "Saving…" : "Save Course"}
        </button>
        {canPublish && (
          <button type="button" disabled={saving} onClick={() => void submit(true)} className={primaryButton}>
            Save &amp; Publish
          </button>
        )}
      </div>
    </form>
  );
}

/** "New Course" (or "Edit Course") button with the course form in a dialog. */
export function CourseFormButton({ course }: { course?: CourseFormValues }) {
  const [open, setOpen] = useState(false);
  const closeGuardRef = useRef<(() => void) | null>(null);
  const title = course ? "Edit Course" : "New Course";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex items-center justify-center gap-gutter-xs ${secondaryButton} px-gutter-md`}
      >
        <Icon name={course ? "edit" : "add"} className="text-title-md" />
        {title}
        <DraftChip form="course" id={course?.id ?? "new"} />
      </button>
      <Modal open={open} title={title} onClose={() => (closeGuardRef.current ? closeGuardRef.current() : setOpen(false))}>
        <Form
          course={course}
          closeGuardRef={closeGuardRef}
          onDone={() => {
            closeGuardRef.current = null;
            setOpen(false);
          }}
        />
      </Modal>
    </>
  );
}
