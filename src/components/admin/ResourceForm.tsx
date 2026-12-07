"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { saveResource } from "@/app/admin/actions";
import { Field, fieldClass, primaryButton, secondaryButton } from "@/components/admin/Field";
import { FileUploader, type UploadedFile } from "@/components/admin/FileUploader";
import type { CourseOption } from "@/lib/admin-content";

const MAX_RESOURCE_BYTES = 1024 * 1024 * 1024;
const TYPES = [
  { value: "pdf", label: "PDF Guide" },
  { value: "poster", label: "Awareness Poster" },
  { value: "worksheet", label: "Worksheet" },
  { value: "audio", label: "Audio Guide" },
] as const;

/**
 * AD2c: upload a PDF, poster, worksheet or audio guide (up to 1 GB). The file
 * goes from the browser straight to the private `resources` bucket; only its
 * path is sent to `saveResource`.
 */
export function ResourceForm({
  courses,
  initialCourseId = "",
  initialLessonId = "",
}: {
  courses: CourseOption[];
  initialCourseId?: string;
  initialLessonId?: string;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [type, setType] = useState<(typeof TYPES)[number]["value"]>("pdf");
  const [description, setDescription] = useState("");
  const [courseId, setCourseId] = useState(initialCourseId);
  const [lessonId, setLessonId] = useState(initialLessonId);
  const [allowDownload, setAllowDownload] = useState(true);
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [coverPath, setCoverPath] = useState<string | undefined>();
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const lessons = courses.find((c) => c.id === courseId)?.lessons ?? [];
  const canSave = !!file && busy === 0 && !saving && title.trim().length > 0;
  const trackBusy = (isBusy: boolean) => setBusy((n) => Math.max(0, n + (isBusy ? 1 : -1)));

  async function save(status: "draft" | "published") {
    if (!file) return;
    setError("");
    setSaving(true);
    try {
      const result = await saveResource({
        title,
        type,
        description,
        courseId: courseId || null,
        lessonId: courseId && lessonId ? lessonId : null,
        status,
        allowDownload,
        filePath: file.path,
        fileName: file.fileName,
        sizeBytes: file.sizeBytes,
        coverPath,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.push("/admin/content?tab=resources");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(event) => event.preventDefault()}
      className="flex flex-col gap-gutter-lg rounded-md border border-outline-variant p-gutter-lg"
    >
      <Field label="Resource Title" htmlFor="resource-title">
        <input
          id="resource-title"
          maxLength={120}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className={fieldClass}
        />
      </Field>

      <Field label="Resource Type" htmlFor="resource-type">
        <select
          id="resource-type"
          value={type}
          onChange={(event) => setType(event.target.value as typeof type)}
          className={fieldClass}
        >
          {TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </Field>

      <Field label="Description" htmlFor="resource-description">
        <textarea
          id="resource-description"
          rows={3}
          maxLength={2000}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          className={fieldClass}
        />
      </Field>

      <Field label="Assign to Topic / Course" htmlFor="resource-course">
        <select
          id="resource-course"
          value={courseId}
          onChange={(event) => {
            setCourseId(event.target.value);
            setLessonId("");
          }}
          className={fieldClass}
        >
          <option value="">Standalone (All Learners)</option>
          {courses.map((course) => (
            <option key={course.id} value={course.id}>
              {course.title}
            </option>
          ))}
        </select>
      </Field>

      {lessons.length > 0 && (
        <Field label="Attach to a video (optional)" htmlFor="resource-lesson">
          <select
            id="resource-lesson"
            value={lessonId}
            onChange={(event) => setLessonId(event.target.value)}
            className={fieldClass}
          >
            <option value="">The whole course</option>
            {lessons.map((lesson) => (
              <option key={lesson.id} value={lesson.id}>
                {lesson.title}
              </option>
            ))}
          </select>
        </Field>
      )}

      <FileUploader
        label="Cover Preview"
        bucket="thumbnails"
        folder={courseId || "standalone"}
        accept="image/jpeg,image/png,image/webp"
        maxBytes={2 * 1024 * 1024}
        hint="JPG, PNG or WebP up to 2 MB"
        onUploaded={(uploaded) => setCoverPath(uploaded.path)}
        onCleared={() => setCoverPath(undefined)}
        onBusyChange={trackBusy}
      />

      <label className="flex items-center justify-between gap-gutter-md rounded-md bg-surface-container-low p-gutter-md">
        <span>
          <span className="block font-title text-title-sm text-on-surface">Allow Offline Download</span>
          <span className="block font-body text-body-sm text-on-surface-variant">
            Learners can save this PDF, poster, or worksheet locally
          </span>
        </span>
        <input
          type="checkbox"
          checked={allowDownload}
          onChange={(event) => setAllowDownload(event.target.checked)}
          aria-label="Allow Offline Download"
          className="h-5 w-5 accent-primary"
        />
      </label>

      <FileUploader
        label="Resource file"
        bucket="resources"
        folder={courseId || "standalone"}
        accept="application/pdf,image/png,image/jpeg,audio/mpeg,.pdf,.png,.jpg,.jpeg,.mp3"
        maxBytes={MAX_RESOURCE_BYTES}
        hint="Supports PDF, PNG, JPG, or MP3 up to 1 GB"
        onUploaded={setFile}
        onCleared={() => setFile(null)}
        onBusyChange={trackBusy}
      />

      {error && (
        <p role="alert" className="font-body text-body-md text-error">
          {error}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-gutter-sm">
        <button type="button" disabled={!canSave} onClick={() => void save("draft")} className={secondaryButton}>
          Save as Unpublished
        </button>
        <button type="button" disabled={!canSave} onClick={() => void save("published")} className={primaryButton}>
          Publish Resource
        </button>
      </div>
    </form>
  );
}
