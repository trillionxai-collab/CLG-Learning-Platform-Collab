"use client";

import { useState } from "react";
import { Field, fieldClass } from "@/components/admin/Field";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { TapLink } from "@/components/ui/TapLink";

/** The library's "Upload Video": AD2b needs a course, so ask for it first. */
export function UploadVideoButton({ courses }: { courses: { id: string; title: string }[] }) {
  const [open, setOpen] = useState(false);
  const [courseId, setCourseId] = useState("");

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center justify-center gap-gutter-xs rounded-full bg-primary px-gutter-md py-gutter-sm font-label text-label-lg text-on-primary hover:bg-on-primary-container"
      >
        <Icon name="video_call" className="text-title-md" />
        Upload Video
      </button>
      <Modal open={open} title="Which course is this video for?" onClose={() => setOpen(false)}>
        {courses.length === 0 ? (
          <p className="font-body text-body-md text-on-surface-variant">Create a course first, then add videos to it.</p>
        ) : (
          <>
            <Field label="Course" htmlFor="upload-video-course">
              <select
                id="upload-video-course"
                value={courseId}
                onChange={(event) => setCourseId(event.target.value)}
                className={fieldClass}
              >
                <option value="">Choose a course</option>
                {courses.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.title}
                  </option>
                ))}
              </select>
            </Field>
            {courseId ? (
              <TapLink
                href={`/admin/content/courses/${courseId}/lessons/new`}
                className="inline-flex items-center justify-center rounded-full bg-primary px-gutter-lg py-gutter-sm font-label text-label-lg text-on-primary hover:bg-on-primary-container"
              >
                Continue
              </TapLink>
            ) : (
              <span className="inline-flex items-center justify-center rounded-full bg-primary px-gutter-lg py-gutter-sm font-label text-label-lg text-on-primary opacity-50">
                Continue
              </span>
            )}
          </>
        )}
      </Modal>
    </>
  );
}
