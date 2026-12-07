import { ContinueLearningStrip } from "@/components/course/ContinueLearningStrip";
import { CourseCard } from "@/components/course/CourseCard";
import { UnlockBanner } from "@/components/course/UnlockBanner";
import { ChipLink } from "@/components/ui/Chip";
import { getViewer } from "@/lib/access";
import { getContinueLearning, listPublishedCourses } from "@/lib/catalog";

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

/** `/` with the current search and topic, changing only the topic. */
function topicHref(topic: string, q: string): string {
  const params = new URLSearchParams();
  if (topic) params.set("topic", topic);
  if (q) params.set("q", q);
  const query = params.toString();
  return query ? `/?${query}` : "/";
}

export default async function DiscoverPage({ searchParams }: PageProps<"/">) {
  const params = await searchParams;
  const topic = first(params.topic);
  const q = first(params.q);

  const viewer = await getViewer();
  const [courses, resume] = await Promise.all([
    listPublishedCourses(),
    getContinueLearning(viewer.userId),
  ]);

  const topics = [...new Set(courses.map((c) => c.topic))].sort((a, b) => a.localeCompare(b));
  const needle = q.toLowerCase();
  const visible = courses.filter(
    (c) =>
      (!topic || c.topic === topic) &&
      (!needle ||
        c.title.toLowerCase().includes(needle) ||
        c.description.toLowerCase().includes(needle)),
  );

  return (
    <main className="flex flex-col gap-gutter-lg pb-gutter-xl">
      <nav
        aria-label="Course topics"
        className="sticky top-12 z-20 flex items-center gap-gutter-sm overflow-x-auto border-b border-outline-variant bg-surface px-gutter-md py-gutter-sm md:top-14 md:border-b-0 md:px-gutter-lg"
      >
        <ChipLink href={topicHref("", q)} active={topic === ""}>
          All
        </ChipLink>
        {topics.map((t) => (
          <ChipLink key={t} href={topicHref(t, q)} active={topic === t}>
            {t}
          </ChipLink>
        ))}
      </nav>

      <div className="flex flex-col gap-gutter-lg px-gutter-md md:px-gutter-lg">
        <h1 className="sr-only">Discover</h1>

        {resume && <ContinueLearningStrip item={resume} />}
        <UnlockBanner hasAccess={viewer.hasAccess} />

        <section aria-labelledby="courses-heading" className="flex flex-col gap-gutter-md">
          <h2 id="courses-heading" className="font-headline text-headline-sm text-on-surface md:text-headline-md">
            {q ? `Results for “${q}”` : "Featured Courses"}
          </h2>
          {visible.length === 0 ? (
            <p className="py-gutter-xl text-center font-body text-body-md text-on-surface-variant">
              No courses found
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-x-gutter-md gap-y-gutter-xl sm:grid-cols-2 xl:grid-cols-3">
              {visible.map((course) => (
                <CourseCard key={course.id} course={course} hasAccess={viewer.hasAccess} />
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
