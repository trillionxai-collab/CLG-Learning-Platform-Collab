import { SavedCard } from "@/components/library/SavedCard";
import { UnlockBanner } from "@/components/course/UnlockBanner";
import { ChipLink } from "@/components/ui/Chip";
import { getViewer } from "@/lib/access";
import { getSavedItems } from "@/lib/library";

const TABS = [
  { key: "all", label: "All" },
  { key: "courses", label: "Courses" },
  { key: "lessons", label: "Lessons" },
] as const;

export default async function SavedPage({ searchParams }: PageProps<"/saved">) {
  const params = await searchParams;
  const requested = Array.isArray(params.tab) ? params.tab[0] : params.tab;
  const tab = TABS.find((t) => t.key === requested)?.key ?? "all";

  const viewer = await getViewer();
  const items = await getSavedItems(viewer.userId);

  const counts = {
    all: items.length,
    courses: items.filter((i) => i.kind === "course").length,
    lessons: items.filter((i) => i.kind === "lesson").length,
  };
  const visible = items.filter(
    (i) => tab === "all" || (tab === "courses" ? i.kind === "course" : i.kind === "lesson"),
  );

  return (
    <main className="flex flex-col gap-gutter-lg px-gutter-md py-gutter-md pb-gutter-xl md:px-gutter-lg">
      <h1 className="font-headline text-headline-md text-on-surface md:text-headline-lg">Saved</h1>
      <nav aria-label="Saved filter" className="flex items-center gap-gutter-sm overflow-x-auto">
        {TABS.map((t) => (
          <ChipLink
            key={t.key}
            href={t.key === "all" ? "/saved" : `/saved?tab=${t.key}`}
            active={tab === t.key}
          >
            {t.label} ({counts[t.key]})
          </ChipLink>
        ))}
      </nav>

      <UnlockBanner hasAccess={viewer.hasAccess} />

      {visible.length === 0 ? (
        <div className="flex flex-col items-center gap-gutter-xs py-gutter-xl text-center">
          <p className="font-title text-title-md text-on-surface">Nothing saved yet</p>
          <p className="font-body text-body-md text-on-surface-variant">
            Tap the bookmark on a course or lesson to keep it here.
          </p>
        </div>
      ) : (
        <section className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((item) => (
            <SavedCard key={`${item.kind}-${item.id}`} item={item} hasAccess={viewer.hasAccess} />
          ))}
        </section>
      )}
    </main>
  );
}
