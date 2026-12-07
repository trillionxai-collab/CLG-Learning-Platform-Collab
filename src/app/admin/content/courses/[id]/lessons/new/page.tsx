import Link from "next/link";
import { notFound } from "next/navigation";
import { VideoUploader } from "@/components/admin/VideoUploader";
import { Icon } from "@/components/ui/Icon";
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
    <main className="flex max-w-3xl flex-col gap-gutter-lg px-gutter-md py-gutter-lg md:px-gutter-lg">
      <div className="flex items-center gap-gutter-sm">
        <Link
          href={`/admin/content/courses/${course.id}`}
          aria-label="Back to course videos"
          className="rounded-full p-gutter-xs text-on-surface-variant hover:bg-surface-container"
        >
          <Icon name="arrow_back" className="text-title-md" />
        </Link>
        <h1 className="font-headline text-headline-lg text-on-surface">Upload Video</h1>
      </div>
      <VideoUploader courseId={course.id} courseTitle={course.title} />
    </main>
  );
}
