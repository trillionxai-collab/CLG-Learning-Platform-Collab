"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteCourse } from "@/app/admin/actions";
import { secondaryButton } from "@/components/admin/Field";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";

function count(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * "Delete Course" on an Unpublished course's page: says what goes with it,
 * asks first, then deletes and returns to the Courses tab. Certificates
 * already earned stay valid. The server refuses a published course.
 */
export function DeleteCourseButton({
  id,
  title,
  videoCount,
  resourceCount,
}: {
  id: string;
  title: string;
  videoCount: number;
  resourceCount: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function confirm() {
    setError("");
    setPending(true);
    try {
      const result = await deleteCourse(id);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setOpen(false);
      router.push("/admin/content?tab=courses");
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError("");
          setOpen(true);
        }}
        className="inline-flex items-center gap-gutter-xs self-start rounded-full px-gutter-sm py-gutter-xs font-label text-label-md text-error hover:bg-error-container"
      >
        <Icon name="delete" className="text-title-sm" />
        Delete Course
      </button>
      <Modal open={open} title="Delete this course?" onClose={() => setOpen(false)}>
        <div className="flex flex-col gap-gutter-sm font-body text-body-md text-on-surface-variant">
          <p>
            <span className="font-title text-title-sm text-on-surface">{title}</span> will be deleted for good, with:
          </p>
          <ul className="list-disc pl-gutter-lg">
            <li>{count(videoCount, "video", "videos")} (also deleted from Bunny)</li>
            <li>{count(resourceCount, "resource and its file", "resources and their files")}</li>
            <li>Learners&apos; progress and saved items for this course</li>
          </ul>
          <p>Certificates learners already earned stay valid.</p>
          <p>This cannot be undone.</p>
        </div>
        {error && (
          <p role="alert" className="font-body text-body-md text-error">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-gutter-sm">
          <button type="button" onClick={() => setOpen(false)} className={secondaryButton}>
            Cancel
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => void confirm()}
            className="rounded-full bg-error px-gutter-lg py-gutter-sm font-label text-label-lg text-on-error disabled:opacity-50"
          >
            {pending ? "Deleting…" : "Delete course"}
          </button>
        </div>
      </Modal>
    </>
  );
}
