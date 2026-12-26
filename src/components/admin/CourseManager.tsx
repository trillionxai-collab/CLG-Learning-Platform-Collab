"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { reorderLessons } from "@/app/admin/actions";
import { CourseFormButton } from "@/components/admin/CourseForm";
import { DeleteCourseButton } from "@/components/admin/DeleteCourseButton";
import { DraftChip } from "@/components/admin/DraftNotice";
import { primaryButton } from "@/components/admin/Field";
import { FreePreviewCard } from "@/components/admin/FreePreviewCard";
import { LessonList, type CourseChoice } from "@/components/admin/LessonList";
import { PublishToggle } from "@/components/admin/PublishToggle";
import { TapLink } from "@/components/ui/TapLink";
import { newResourceDraftId } from "@/lib/drafts";
import { ResourceTable } from "@/components/admin/ResourceTable";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Thumbnail } from "@/components/ui/Thumbnail";
import type { AdminCourse } from "@/lib/admin-content";

const number = new Intl.NumberFormat("en-IN");
const smallPrimary =
  "rounded-full bg-primary px-gutter-md py-gutter-xs font-label text-label-lg text-on-primary hover:bg-on-primary-container disabled:opacity-50";

/**
 * AD2d: the course card and free preview on the left, the videos and the
 * course's resources on the right. The video order is kept here until
 * "Save Changes" (desktop) or "Save Order" (mobile).
 */
export function CourseManager({
  course,
  courses,
  editId,
}: {
  course: AdminCourse;
  /** Every course, for moving a video to another one. */
  courses: CourseChoice[];
  editId: string | null;
}) {
  const router = useRouter();
  const [order, setOrder] = useState(course.lessons.map((l) => l.id));
  const [saving, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const dirty = order.some((id, index) => id !== course.lessons[index]?.id);
  const coursePage = `/admin/content/courses/${course.id}`;
  const addResource = `/admin/content/resources/new?courseId=${course.id}&returnTo=${encodeURIComponent(coursePage)}`;
  const previewId = course.lessons.find((l) => l.isFreePreview)?.id ?? null;
  const videos = `${course.lessonCount} ${course.lessonCount === 1 ? "video" : "videos"}`;

  function move(index: number, delta: -1 | 1) {
    const next = [...order];
    [next[index], next[index + delta]] = [next[index + delta], next[index]];
    setOrder(next);
    setMessage("");
  }

  function saveOrder() {
    setError("");
    setMessage("");
    startTransition(async () => {
      try {
        const result = await reorderLessons({ courseId: course.id, orderedIds: order });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setMessage("Order saved");
        router.refresh();
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  }

  const editCourse = (
    <CourseFormButton
      course={{
        id: course.id,
        title: course.title,
        description: course.description,
        topic: course.topic,
        status: course.status,
        thumbnail: course.thumbnail,
        updatedAt: course.updatedAt,
      }}
    />
  );
  const addVideo = (
    <ButtonLink href={`${coursePage}/lessons/new`} className="gap-gutter-xs">
      <Icon name="video_call" className="text-title-md" />
      Add Video
      <DraftChip form="lesson-new" id={course.id} />
    </ButtonLink>
  );

  return (
    <main className="flex flex-col pb-gutter-lg">
      <header className="sticky top-12 z-20 flex items-center gap-gutter-sm border-b border-outline-variant bg-surface px-gutter-md py-gutter-sm md:top-14 md:px-gutter-lg">
        <TapLink
          href="/admin/content?tab=courses"
          aria-label="Back to Content Library"
          className="rounded-full p-gutter-xs text-on-surface-variant hover:bg-surface-container"
        >
          <Icon name="arrow_back" className="text-title-md" />
        </TapLink>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-headline text-headline-sm text-on-surface md:text-headline-lg">
            <span className="hidden md:inline">Manage </span>Course Videos
          </h1>
          <p className="hidden truncate font-body text-body-md text-on-surface-variant md:block">{course.title}</p>
        </div>
        <div className="hidden items-center gap-gutter-sm md:flex">
          {editCourse}
          {addVideo}
          <button type="button" disabled={!dirty || saving} onClick={saveOrder} className={primaryButton}>
            Save Changes
          </button>
        </div>
        <button type="button" disabled={!dirty || saving} onClick={saveOrder} className={`${smallPrimary} md:hidden`}>
          Save Order
        </button>
      </header>

      {(message || error) && (
        <div className="px-gutter-md pt-gutter-sm md:px-gutter-lg">
          {message && (
            <p role="status" className="font-body text-body-md text-success">
              {message}
            </p>
          )}
          {error && (
            <p role="alert" className="font-body text-body-md text-error">
              {error}
            </p>
          )}
        </div>
      )}

      <div className="grid items-start gap-gutter-lg px-gutter-md py-gutter-lg md:px-gutter-lg lg:grid-cols-[300px_minmax(0,1fr)]">
        <div className="flex flex-col gap-gutter-md lg:sticky lg:top-32">
          <section
            aria-label="Course summary"
            className="flex gap-gutter-md rounded-md border border-outline-variant p-gutter-sm lg:flex-col lg:p-gutter-md"
          >
            <Thumbnail path={course.thumbnailPath} alt={course.title} className="w-28 shrink-0 rounded-sm lg:w-full" />
            <div className="min-w-0 flex-1">
              <div className="hidden flex-wrap items-center gap-gutter-xs lg:flex">
                <Badge>Platform Pass</Badge>
              </div>
              <p className="line-clamp-2 font-title text-title-md text-on-surface lg:mt-gutter-xs lg:font-headline lg:text-headline-sm">
                {course.title}
              </p>
              <p className="font-body text-body-sm tabular-nums text-on-surface-variant">
                <span className="lg:hidden">{videos}</span>
                <span className="hidden lg:inline">
                  {videos} • {number.format(course.enrolled)} enrolled learners
                </span>
              </p>
            </div>
          </section>
          <section
            aria-label="Course visibility"
            className="flex flex-col gap-gutter-sm rounded-md border border-outline-variant p-gutter-md"
          >
            <div className="flex items-start justify-between gap-gutter-md">
              <div className="min-w-0">
                <p className="font-title text-title-sm text-on-surface">Course visibility</p>
                <p className="font-body text-body-sm text-on-surface-variant">
                  {course.status === "published"
                    ? "Learners can see this course"
                    : "Hidden from learners until published"}
                </p>
              </div>
              <PublishToggle kind="course" id={course.id} title={course.title} status={course.status} showLabel />
            </div>
            {course.status === "draft" && (
              <DeleteCourseButton
                id={course.id}
                title={course.title}
                videoCount={course.lessonCount}
                resourceCount={course.resources.length}
              />
            )}
          </section>
          <div className="flex flex-wrap gap-gutter-sm md:hidden">
            {editCourse}
            {addVideo}
          </div>
          <FreePreviewCard key={previewId ?? "none"} courseId={course.id} lessons={course.lessons} previewId={previewId} />
        </div>

        <div className="flex min-w-0 flex-col gap-gutter-xl">
          <LessonList
            courseId={course.id}
            courses={courses}
            lessons={course.lessons}
            order={order}
            onMove={move}
            editId={editId}
          />

          <section id="resources" aria-labelledby="course-resources" className="flex scroll-mt-32 flex-col gap-gutter-sm">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div>
                <h2 id="course-resources" className="font-headline text-headline-sm text-on-surface">
                  Resources
                </h2>
                <p className="font-body text-body-sm text-on-surface-variant">
                  PDFs, posters, worksheets and audio guides for this course or one of its videos
                </p>
              </div>
              <TapLink
                href={addResource}
                className="inline-flex items-center gap-gutter-xs rounded-full border border-outline-variant px-gutter-md py-gutter-xs font-label text-label-lg text-on-surface hover:bg-surface-container"
              >
                <Icon name="add" className="text-title-sm" />
                Add Resource
                <DraftChip form="resource" id={newResourceDraftId(course.id, "")} />
              </TapLink>
            </div>
            {course.resources.length === 0 ? (
              <p className="rounded-md border border-outline-variant p-gutter-md font-body text-body-md text-on-surface-variant">
                No resources for this course yet. Add a PDF, poster, worksheet or audio guide.
              </p>
            ) : (
              <ResourceTable resources={course.resources} returnTo={coursePage} showVideo />
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
