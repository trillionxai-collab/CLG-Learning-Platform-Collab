import { MediaRow } from "@/components/course/MediaRow";
import { UnlockBanner } from "@/components/course/UnlockBanner";
import { ButtonLink } from "@/components/ui/Button";
import { ChipNav } from "@/components/ui/Chip";
import { TapLink } from "@/components/ui/TapLink";
import { getViewer } from "@/lib/access";
import { formatDuration } from "@/lib/format";
import { getMyCourses, type MyCourse } from "@/lib/library";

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
    <main className="max-w-[860px] pb-gutter-xl md:pl-gutter-sm md:pr-gutter-lg">
      <h1 className="px-3 pb-gutter-sm pt-gutter-sm text-[22px] font-bold leading-7 text-on-surface md:px-gutter-sm md:pt-gutter-xs md:text-[28px] md:leading-9">
        My Courses
      </h1>
      <ChipNav
        label="Course filter"
        chips={TABS.map((t) => ({
          href: t.key === "all" ? "/my-courses" : `/my-courses?tab=${t.key}`,
          label: `${t.label} (${counts[t.key]})`,
          active: tab === t.key,
        }))}
      />
      <UnlockBanner hasAccess={viewer.hasAccess} />

      {visible.length === 0 ? (
        <div className="flex flex-col items-center gap-gutter-md px-3 py-gutter-xl text-center">
          <p className="font-body text-body-md text-on-surface-variant">
            {courses.length === 0
              ? "You haven't started a course yet."
              : "No courses in this list yet."}
          </p>
          {courses.length === 0 && <ButtonLink href="/">Browse Courses</ButtonLink>}
        </div>
      ) : (
        <section aria-label="Courses" className="pt-gutter-xs md:pt-gutter-sm">
          {visible.map((course) => (
            <CourseRow key={course.courseId} course={course} hasAccess={viewer.hasAccess} />
          ))}
        </section>
      )}
    </main>
  );
}

function CourseRow({ course, hasAccess }: { course: MyCourse; hasAccess: boolean }) {
  const finished = course.percent === 100;
  return (
    <MediaRow
      size="lg"
      // Without access the course's own address picks the free preview.
      href={hasAccess ? `/courses/${course.slug}/lessons/${course.nextLessonId}` : `/courses/${course.slug}`}
      title={course.title}
      meta={finished ? "Completed" : `${course.completed} of ${course.total} lessons watched`}
      thumbnailPath={course.thumbnailPath}
      badge={course.durationSeconds > 0 ? formatDuration(course.durationSeconds) : undefined}
      percent={course.percent}
      extra={
        course.credentialId && (
          <TapLink
            href={`/certificates/${course.credentialId}`}
            className="-ml-gutter-xs inline-block rounded-sm px-gutter-xs py-gutter-xs font-label text-label-md text-primary hover:underline md:text-label-lg"
          >
            View certificate
          </TapLink>
        )
      }
    />
  );
}
