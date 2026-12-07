import Link from "next/link";
import { ResourceForm } from "@/components/admin/ResourceForm";
import { Icon } from "@/components/ui/Icon";
import { requireAdmin } from "@/lib/admin-auth";
import { getCourseOptions } from "@/lib/admin-content";

/** AD2c: upload a resource (PDF, poster, worksheet or audio guide). */
export default async function UploadResourcePage({ searchParams }: PageProps<"/admin/content/resources/new">) {
  await requireAdmin();
  const params = await searchParams;
  const courses = await getCourseOptions();

  // Links like "Attach resource" can preselect a course and video.
  const wantedCourse = typeof params.courseId === "string" ? params.courseId : "";
  const course = courses.find((c) => c.id === wantedCourse);
  const wantedLesson = typeof params.lessonId === "string" ? params.lessonId : "";

  return (
    <main className="flex max-w-3xl flex-col gap-gutter-lg px-gutter-md py-gutter-lg md:px-gutter-lg">
      <div className="flex items-center gap-gutter-sm">
        <Link
          href="/admin/content?tab=resources"
          aria-label="Back to Content Library"
          className="rounded-full p-gutter-xs text-on-surface-variant hover:bg-surface-container"
        >
          <Icon name="arrow_back" className="text-title-md" />
        </Link>
        <h1 className="font-headline text-headline-lg text-on-surface">Upload Resource</h1>
      </div>
      <ResourceForm
        courses={courses}
        initialCourseId={course?.id ?? ""}
        initialLessonId={course?.lessons.some((l) => l.id === wantedLesson) ? wantedLesson : ""}
      />
    </main>
  );
}
