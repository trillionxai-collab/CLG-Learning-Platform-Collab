import { ResourceForm } from "@/components/admin/ResourceForm";
import { requireAdmin } from "@/lib/admin-auth";
import { getCourseOptions } from "@/lib/admin-content";
import { safeReturnTo } from "@/lib/return-to";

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
    <ResourceForm
      courses={courses}
      initialCourseId={course?.id ?? ""}
      initialLessonId={course?.lessons.some((l) => l.id === wantedLesson) ? wantedLesson : ""}
      returnTo={safeReturnTo(params.returnTo, "/admin/content?tab=resources")}
    />
  );
}
