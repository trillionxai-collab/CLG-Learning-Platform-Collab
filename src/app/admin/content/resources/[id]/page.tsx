import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ResourceForm } from "@/components/admin/ResourceForm";
import { Icon } from "@/components/ui/Icon";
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
    <main className="flex max-w-3xl flex-col gap-gutter-lg px-gutter-md py-gutter-lg md:px-gutter-lg">
      <div className="flex items-center gap-gutter-sm">
        <Link
          href="/admin/content?tab=resources"
          aria-label="Back to Content Library"
          className="rounded-full p-gutter-xs text-on-surface-variant hover:bg-surface-container"
        >
          <Icon name="arrow_back" className="text-title-md" />
        </Link>
        <h1 className="font-headline text-headline-lg text-on-surface">Edit Resource</h1>
      </div>
      <ResourceForm courses={courses} resource={resource} />
    </main>
  );
}
