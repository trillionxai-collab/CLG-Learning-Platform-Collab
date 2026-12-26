import { Icon } from "@/components/ui/Icon";
import { TapLink } from "@/components/ui/TapLink";
import type { LessonResource } from "@/lib/admin-content";
import { RESOURCE_TYPE_LABELS } from "@/lib/content-utils";

const SHOWN = 2;

/**
 * A video's resources by name, each opening its Edit page (back to `returnTo`
 * after saving); past two, "+N more" opens `moreHref`.
 */
export function LessonResources({
  resources,
  returnTo,
  moreHref,
}: {
  resources: LessonResource[];
  returnTo: string;
  moreHref: string;
}) {
  if (resources.length === 0) return <>No attachments yet</>;
  const back = `?returnTo=${encodeURIComponent(returnTo)}`;
  const more = resources.length - SHOWN;
  return (
    <>
      {resources.slice(0, SHOWN).map((r, i) => (
        <span key={r.id}>
          {i > 0 && " • "}
          <TapLink
            href={`/admin/content/resources/${r.id}${back}`}
            title={`Edit ${r.title}`}
            className="inline-flex items-center gap-0.5 align-bottom text-on-surface hover:underline"
          >
            <Icon name="description" className="text-body-md" />
            {r.title}
            <span className="text-on-surface-variant">({RESOURCE_TYPE_LABELS[r.type] ?? r.type})</span>
          </TapLink>
        </span>
      ))}
      {more > 0 && (
        <>
          {" • "}
          <TapLink href={moreHref} className="hover:text-on-surface hover:underline">
            +{more} more
          </TapLink>
        </>
      )}
    </>
  );
}
