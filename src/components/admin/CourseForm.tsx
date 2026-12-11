"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { saveCourse } from "@/app/admin/actions";
import { Field, fieldClass, primaryButton, secondaryButton } from "@/components/admin/Field";
import { FileUploader } from "@/components/admin/FileUploader";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import type { PickedImage } from "@/lib/image-crop";

export type CourseFormValues = {
  id: string;
  title: string;
  description: string;
  topic: string;
  status: "draft" | "published";
  thumbnail: PickedImage | null;
};

function Form({ course, onDone }: { course?: CourseFormValues; onDone: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState(course?.title ?? "");
  const [description, setDescription] = useState(course?.description ?? "");
  const [topic, setTopic] = useState(course?.topic ?? "");
  const [status, setStatus] = useState<"draft" | "published">(course?.status ?? "draft");
  const [thumbnailPath, setThumbnailPath] = useState<string | undefined>();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit() {
    setError("");
    setSaving(true);
    try {
      const result = await saveCourse({
        id: course?.id,
        title,
        description,
        topic,
        status,
        thumbnail: thumbnailPath ? { path: thumbnailPath, sourcePath: null, crop: null } : undefined,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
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
      <FileUploader
        label="Thumbnail"
        bucket="thumbnails"
        folder={course?.id ?? "standalone"}
        accept="image/jpeg,image/png,image/webp"
        maxBytes={2 * 1024 * 1024}
        hint="JPG, PNG or WebP up to 2 MB"
        onUploaded={(file) => setThumbnailPath(file.path)}
        onCleared={() => setThumbnailPath(undefined)}
        onBusyChange={setUploading}
      />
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
      <div className="flex justify-end gap-gutter-sm">
        <button type="button" onClick={onDone} className={secondaryButton}>
          Cancel
        </button>
        <button type="submit" disabled={saving || uploading} className={primaryButton}>
          Save Course
        </button>
      </div>
    </form>
  );
}

/** "New Course" (or "Edit Course") button with the course form in a dialog. */
export function CourseFormButton({ course }: { course?: CourseFormValues }) {
  const [open, setOpen] = useState(false);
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
      </button>
      <Modal open={open} title={title} onClose={() => setOpen(false)}>
        <Form course={course} onDone={() => setOpen(false)} />
      </Modal>
    </>
  );
}
