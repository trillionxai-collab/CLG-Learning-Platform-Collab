import { notFound } from "next/navigation";
import { VideoUploader } from "@/components/admin/VideoUploader";
import { requireAdmin } from "@/lib/admin-auth";
import { getAdminCourse, getCourseOptions } from "@/lib/admin-content";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** AD2b: upload a video to a course; the course can be switched before the upload starts. */
export default async function UploadVideoPage({ params }: PageProps<"/admin/content/courses/[id]/lessons/new">) {
  await requireAdmin();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const [course, options] = await Promise.all([getAdminCourse(id), getCourseOptions()]);
  if (!course) notFound();

  return <VideoUploader courseId={course.id} courses={options.map(({ id, title }) => ({ id, title }))} />;
}
