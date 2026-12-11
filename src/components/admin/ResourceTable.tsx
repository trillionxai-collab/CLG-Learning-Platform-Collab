import Link from "next/link";
import { DeleteResourceButton } from "@/components/admin/DeleteResourceButton";
import { PublishToggle } from "@/components/admin/PublishToggle";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import type { ResourceRow } from "@/lib/admin-content";
import { formatBytes } from "@/lib/format";

const TYPE_LABELS: Record<string, string> = {
  pdf: "PDF Guide",
  poster: "Awareness Poster",
  worksheet: "Worksheet",
  audio: "Audio Guide",
};

const th = "px-gutter-md py-gutter-sm text-left font-label text-label-md uppercase tracking-wide text-on-surface-variant";
const td = "px-gutter-md py-gutter-sm align-middle";

type Row = ResourceRow & { lessonTitle?: string | null };

/**
 * Resources with their type, status, Publish switch, Edit and Delete. The
 * library shows the course on each row; the course page (AD2d) shows the
 * video instead and sends Edit and Delete back to itself (`returnTo`).
 */
export function ResourceTable({
  resources,
  returnTo,
  showCourse = false,
  showVideo = false,
}: {
  resources: Row[];
  returnTo?: string;
  showCourse?: boolean;
  showVideo?: boolean;
}) {
  const head = ["Resource", "Type", ...(showVideo ? ["Video"] : []), "Status", "Publish", ""];
  const back = returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : "";

  return (
    <div className="overflow-x-auto rounded-md border border-outline-variant">
      <table aria-label="Resources" className="w-full min-w-[640px] border-collapse">
        <thead className="bg-surface-container-low">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className={th}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-outline-variant">
          {resources.map((r) => (
            <tr key={r.id}>
              <td className={td}>
                <p className="font-title text-title-sm text-on-surface">{r.title}</p>
                <p className="font-body text-body-sm tabular-nums text-on-surface-variant">
                  {r.fileName} • {formatBytes(r.sizeBytes)}
                  {showCourse && r.courseTitle && ` • ${r.courseTitle}`}
                </p>
              </td>
              <td className={`${td} font-body text-body-md text-on-surface`}>{TYPE_LABELS[r.type] ?? r.type}</td>
              {showVideo && (
                <td className={`${td} font-body text-body-md text-on-surface`}>{r.lessonTitle ?? "Whole course"}</td>
              )}
              <td className={td}>
                {r.status === "published" ? <Badge tone="success">Published</Badge> : <Badge>Unpublished</Badge>}
              </td>
              <td className={td}>
                <PublishToggle kind="resource" id={r.id} title={r.title} status={r.status} />
              </td>
              <td className={td}>
                <div className="flex items-center justify-end gap-gutter-xs">
                  <Link
                    href={`/admin/content/resources/${r.id}${back}`}
                    aria-label={`Edit ${r.title}`}
                    className="inline-flex rounded-full p-gutter-xs text-on-surface-variant hover:bg-surface-container"
                  >
                    <Icon name="edit" className="text-title-md" />
                  </Link>
                  <DeleteResourceButton
                    id={r.id}
                    title={r.title}
                    variant="icon"
                    returnTo={returnTo ?? "/admin/content?tab=resources"}
                  />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
