import { CourseCard, courseMeta } from "@/components/course/CourseCard";
import { MediaRow } from "@/components/course/MediaRow";
import { UnlockBanner } from "@/components/course/UnlockBanner";
import { ChipNav } from "@/components/ui/Chip";
import { getViewer } from "@/lib/access";
import { getDiscoverCourses } from "@/lib/catalog";
import { courseHref } from "@/lib/course-entry";
import { lessonsLabel } from "@/lib/format";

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
  const courses = await getDiscoverCourses(viewer);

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
    <main className="pb-gutter-xl md:pl-gutter-sm md:pr-gutter-lg">
      <h1 className="sr-only">Discover</h1>
      <ChipNav
        label="Course topics"
        chips={["", ...topics].map((t) => ({ href: topicHref(t, q), label: t || "All", active: topic === t }))}
      />

      <div className="flex flex-col gap-3 md:gap-gutter-lg md:px-gutter-sm">
        <UnlockBanner hasAccess={viewer.hasAccess} />

        {visible.length === 0 && (
          <p className="py-gutter-xl text-center font-body text-body-md text-on-surface-variant">
            No courses found
          </p>
        )}
        {q && visible.length > 0 && (
          <section aria-label={`Results for “${q}”`} className="md:hidden">
            {visible.map((course) => (
              <MediaRow
                key={course.id}
                href={courseHref(course)}
                title={course.title}
                meta={courseMeta(course)}
                thumbnailPath={course.thumbnailPath}
                badge={lessonsLabel(course.lessonCount)}
                percent={course.resume?.percent}
              />
            ))}
          </section>
        )}
        <section
          aria-label="Courses"
          className={`${q ? "hidden" : ""} md:grid md:grid-cols-2 md:gap-x-gutter-md md:gap-y-9 lg:grid-cols-3`}
        >
          {visible.map((course) => (
            <CourseCard key={course.id} course={course} />
          ))}
        </section>
      </div>
    </main>
  );
}
