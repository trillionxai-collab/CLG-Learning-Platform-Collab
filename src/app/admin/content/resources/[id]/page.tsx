import { notFound } from "next/navigation";
import { z } from "zod";
import { ResourceForm } from "@/components/admin/ResourceForm";
import { requireAdmin } from "@/lib/admin-auth";
import { getAdminResource, getCourseOptions } from "@/lib/admin-content";

/** Edit or delete a resource. An unknown or malformed id is a 404. */
export default async function EditResourcePage({ params }: PageProps<"/admin/content/resources/[id]">) {
  await requireAdmin();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [resource, courses] = await Promise.all([getAdminResource(id), getCourseOptions()]);
  if (!resource) notFound();

  return (
    <ResourceForm courses={courses} resource={resource} />
  );
}
