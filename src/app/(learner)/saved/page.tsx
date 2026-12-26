import { MediaRow } from "@/components/course/MediaRow";
import { SaveButton } from "@/components/course/SaveButton";
import { UnlockBanner } from "@/components/course/UnlockBanner";
import { ChipNav } from "@/components/ui/Chip";
import { getViewer } from "@/lib/access";
import { formatClock, lessonsLabel } from "@/lib/format";
import { getSavedItems, type SavedItem } from "@/lib/library";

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
    <main className="max-w-[860px] pb-gutter-xl md:pl-gutter-sm md:pr-gutter-lg">
      <h1 className="px-3 pb-gutter-sm pt-gutter-sm text-[22px] font-bold leading-7 text-on-surface md:px-gutter-sm md:pt-gutter-xs md:text-[28px] md:leading-9">
        Saved
      </h1>
      <ChipNav
        label="Saved filter"
        chips={TABS.map((t) => ({
          href: t.key === "all" ? "/saved" : `/saved?tab=${t.key}`,
          label: `${t.label} (${counts[t.key]})`,
          active: tab === t.key,
        }))}
      />
      <UnlockBanner hasAccess={viewer.hasAccess} />

      {visible.length === 0 ? (
        <div className="flex flex-col items-center gap-gutter-xs px-3 py-gutter-xl text-center">
          <p className="font-title text-title-md text-on-surface">Nothing saved yet</p>
          <p className="font-body text-body-md text-on-surface-variant">
            Tap the bookmark on a course or lesson to keep it here.
          </p>
        </div>
      ) : (
        <section aria-label="Saved items" className="pt-gutter-xs md:pt-gutter-sm">
          {visible.map((item) => (
            <SavedRow key={`${item.kind}-${item.id}`} item={item} />
          ))}
        </section>
      )}
    </main>
  );
}

function SavedRow({ item }: { item: SavedItem }) {
  const course = item.kind === "course";
  return (
    <MediaRow
      size="lg"
      href={course ? `/courses/${item.slug}` : `/courses/${item.courseSlug}/lessons/${item.id}`}
      title={item.title}
      meta={course ? `Course · ${item.topic}` : `Lesson ${item.number} · ${item.courseTitle}`}
      thumbnailPath={item.thumbnailPath}
      badge={
        course
          ? lessonsLabel(item.lessonCount)
          : item.durationSeconds > 0
            ? formatClock(item.durationSeconds)
            : undefined
      }
      action={
        <SaveButton
          variant="icon"
          {...(course ? { courseId: item.id } : { lessonId: item.id })}
          title={item.title}
          initialSaved
        />
      }
    />
  );
}
