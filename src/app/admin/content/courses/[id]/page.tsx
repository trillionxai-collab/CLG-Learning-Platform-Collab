import Link from "next/link";
import { notFound } from "next/navigation";
import { CourseFormButton } from "@/components/admin/CourseForm";
import { LessonList } from "@/components/admin/LessonList";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Thumbnail } from "@/components/ui/Thumbnail";
import { requireAdmin } from "@/lib/admin-auth";
import { getAdminCourse } from "@/lib/admin-content";
import { freePreviewLabel } from "@/lib/content-utils";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const number = new Intl.NumberFormat("en-IN");

/** AD2d: one course's videos. */
export default async function ManageCourseVideosPage({
  params,
  searchParams,
}: PageProps<"/admin/content/courses/[id]">) {
  await requireAdmin();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const course = await getAdminCourse(id);
  if (!course) notFound();

  const edit = (await searchParams).edit;
  const editId = typeof edit === "string" && course.lessons.some((l) => l.id === edit) ? edit : null;

  return (
    <main className="flex flex-col gap-gutter-lg px-gutter-md py-gutter-lg md:px-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex items-center gap-gutter-sm">
          <Link
            href="/admin/content?tab=courses"
            aria-label="Back to Content Library"
            className="rounded-full p-gutter-xs text-on-surface-variant hover:bg-surface-container"
          >
            <Icon name="arrow_back" className="text-title-md" />
          </Link>
          <div>
            <h1 className="font-headline text-headline-lg text-on-surface">Manage Course Videos</h1>
            <p className="font-body text-body-md text-on-surface-variant">{course.title}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-gutter-sm">
          <CourseFormButton
            course={{
              id: course.id,
              title: course.title,
              description: course.description,
              topic: course.topic,
              status: course.status,
              thumbnail: course.thumbnail,
            }}
          />
          <ButtonLink href={`/admin/content/courses/${course.id}/lessons/new`} className="gap-gutter-xs">
            <Icon name="video_call" className="text-title-md" />
            Add Video
          </ButtonLink>
        </div>
      </div>

      <section
        aria-label="Course summary"
        className="flex flex-wrap items-center gap-gutter-md rounded-md border border-outline-variant p-gutter-md"
      >
        <Thumbnail path={course.thumbnailPath} alt={course.title} className="w-40 shrink-0 rounded-sm" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            {course.status === "published" ? <Badge tone="success">Published</Badge> : <Badge>Unpublished</Badge>}
            <Badge>Platform Pass</Badge>
          </div>
          <p className="mt-gutter-xs font-headline text-headline-sm text-on-surface">{course.title}</p>
          <p className="font-body text-body-sm tabular-nums text-on-surface-variant">
            {course.lessonCount} {course.lessonCount === 1 ? "video" : "videos"} • {number.format(course.enrolled)} enrolled
            learners
          </p>
        </div>
        <div>
          <p className="font-label text-label-md text-on-surface-variant">Optional Free Preview Video</p>
          <p className="font-body text-body-md tabular-nums text-on-surface">{freePreviewLabel(course.freePreview)}</p>
        </div>
      </section>

      {/* Remount (fresh local order) when a lesson is added or removed, but not
          after a reorder: the list already shows that order, and remounting
          would wipe the "Order saved" message. */}
      <LessonList
        key={course.lessons.map((l) => l.id).sort().join()}
        courseId={course.id}
        lessons={course.lessons}
        editId={editId}
      />
    </main>
  );
}
