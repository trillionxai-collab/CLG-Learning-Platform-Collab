import { notFound } from "next/navigation";
import { VideoUploader } from "@/components/admin/VideoUploader";
import { requireAdmin } from "@/lib/admin-auth";
import { getAdminCourse } from "@/lib/admin-content";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** AD2b: upload a video to a course. */
export default async function UploadVideoPage({ params }: PageProps<"/admin/content/courses/[id]/lessons/new">) {
  await requireAdmin();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const course = await getAdminCourse(id);
  if (!course) notFound();

  return (
    <VideoUploader courseId={course.id} courseTitle={course.title} />
  );
}
