import { notFound } from "next/navigation";
import { z } from "zod";
import { ResourceForm } from "@/components/admin/ResourceForm";
import { requireAdmin } from "@/lib/admin-auth";
import { getAdminResource, getCourseOptions } from "@/lib/admin-content";
import { safeReturnTo } from "@/lib/return-to";

/** Edit or delete a resource. An unknown or malformed id is a 404. */
export default async function EditResourcePage({ params, searchParams }: PageProps<"/admin/content/resources/[id]">) {
  await requireAdmin();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [resource, courses] = await Promise.all([getAdminResource(id), getCourseOptions()]);
  if (!resource) notFound();

  const returnTo = safeReturnTo((await searchParams).returnTo, "/admin/content?tab=resources");
  return <ResourceForm courses={courses} resource={resource} returnTo={returnTo} />;
}
