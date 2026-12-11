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

type Fields = { title: string; description: string; topic: string; status: "draft" | "published" };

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
    status: course?.status ?? "draft",
  };
  const [title, setTitle] = useState(server.title);
  const [description, setDescription] = useState(server.description);
  const [topic, setTopic] = useState(server.topic);
  const [status, setStatus] = useState(server.status);
  const [image, setImage] = useState<PendingImage | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const fields: Fields = { title, description, topic, status };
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
      setStatus(f.status);
      setImage(i);
    },
  });

  function reset() {
    setTitle(server.title);
    setDescription(server.description);
    setTopic(server.topic);
    setStatus(server.status);
    setImage(null);
  }

  function requestClose() {
    if (dirty) setConfirming(true);
    else onDone();
  }
  useEffect(() => {
    closeGuardRef.current = requestClose;
  });

  async function submit() {
    setError("");
    setSaving(true);
    try {
      const result = await saveWithImage(image, course?.id ?? "standalone", (thumbnail) =>
        saveCourse({ id: course?.id, title, description, topic, status, thumbnail }),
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
        void submit();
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
      <Field label="Status" htmlFor="course-status">
        <select
          id="course-status"
          value={status}
          onChange={(event) => setStatus(event.target.value as "draft" | "published")}
          className={fieldClass}
        >
          <option value="draft">Unpublished (Draft)</option>
          <option value="published">Published</option>
        </select>
      </Field>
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
      <div className="flex justify-end gap-gutter-sm">
        <button type="button" onClick={requestClose} className={secondaryButton}>
          Cancel
        </button>
        <button type="submit" disabled={saving} className={primaryButton}>
          {saving ? "Saving…" : "Save Course"}
        </button>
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
