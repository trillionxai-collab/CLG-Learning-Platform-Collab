import { notFound } from "next/navigation";
import { CourseManager } from "@/components/admin/CourseManager";
import { requireAdmin } from "@/lib/admin-auth";
import { getAdminCourse } from "@/lib/admin-content";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** AD2d: one course's videos, free preview and resources. */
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

  // Remount (fresh local order) when a lesson is added or removed, but not
  // after a reorder: the page already shows that order, and remounting would
  // wipe the "Order saved" message.
  return (
    <CourseManager key={course.lessons.map((l) => l.id).sort().join()} course={course} editId={editId} />
  );
}
