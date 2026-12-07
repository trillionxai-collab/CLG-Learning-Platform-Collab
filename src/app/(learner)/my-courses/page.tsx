import { MyCourseCard } from "@/components/library/MyCourseCard";
import { UnlockBanner } from "@/components/course/UnlockBanner";
import { ButtonLink } from "@/components/ui/Button";
import { ChipLink } from "@/components/ui/Chip";
import { getViewer } from "@/lib/access";
import { getMyCourses } from "@/lib/library";

const TABS = [
  { key: "all", label: "All" },
  { key: "in-progress", label: "In Progress" },
  { key: "completed", label: "Completed" },
] as const;

export default async function MyCoursesPage({ searchParams }: PageProps<"/my-courses">) {
  const params = await searchParams;
  const requested = Array.isArray(params.tab) ? params.tab[0] : params.tab;
  const tab = TABS.find((t) => t.key === requested)?.key ?? "all";

  const viewer = await getViewer();
  const courses = await getMyCourses(viewer.userId);

  const counts = {
    all: courses.length,
    "in-progress": courses.filter((c) => c.percent < 100).length,
    completed: courses.filter((c) => c.percent === 100).length,
  };
  const visible = courses.filter(
    (c) => tab === "all" || (tab === "completed" ? c.percent === 100 : c.percent < 100),
  );

  return (
    <main className="flex flex-col gap-gutter-lg px-gutter-md py-gutter-md pb-gutter-xl md:px-gutter-lg">
      <h1 className="font-headline text-headline-md text-on-surface md:text-headline-lg">My Courses</h1>
      <nav aria-label="Course filter" className="flex items-center gap-gutter-sm overflow-x-auto">
        {TABS.map((t) => (
          <ChipLink
            key={t.key}
            href={t.key === "all" ? "/my-courses" : `/my-courses?tab=${t.key}`}
            active={tab === t.key}
          >
            {t.label} ({counts[t.key]})
          </ChipLink>
        ))}
      </nav>

      <UnlockBanner hasAccess={viewer.hasAccess} />

      {visible.length === 0 ? (
        <div className="flex flex-col items-center gap-gutter-md py-gutter-xl text-center">
          <p className="font-body text-body-md text-on-surface-variant">
            {courses.length === 0
              ? "You haven't started a course yet."
              : "No courses in this list yet."}
          </p>
          {courses.length === 0 && <ButtonLink href="/">Browse Courses</ButtonLink>}
        </div>
      ) : (
        <section className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((course) => (
            <MyCourseCard key={course.courseId} course={course} hasAccess={viewer.hasAccess} />
          ))}
        </section>
      )}
    </main>
  );
}
