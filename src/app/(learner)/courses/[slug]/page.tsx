import { notFound } from "next/navigation";
import { SaveButton } from "@/components/course/SaveButton";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { TapLink } from "@/components/ui/TapLink";
import { Thumbnail } from "@/components/ui/Thumbnail";
import { getViewer } from "@/lib/access";
import { getPublishedCourse, getResumeLessonId } from "@/lib/catalog";
import { formatClock, formatDuration, lessonCountLabel } from "@/lib/format";
import { isSaved } from "@/lib/library";
import { formatInr } from "@/lib/money";
import { getPaymentSettings } from "@/lib/payments";

const INCLUDES = [
  { icon: "layers", text: "All courses and lessons" },
  { icon: "play_circle", text: "All HD video lessons & PDFs" },
  { icon: "workspace_premium", text: "Completion certificates" },
  { icon: "smartphone", text: "Watch on mobile and desktop" },
];

export default async function CoursePage({ params }: PageProps<"/courses/[slug]">) {
  const { slug } = await params;
  const [viewer, course] = await Promise.all([getViewer(), getPublishedCourse(slug)]);
  if (!course) notFound();

  const [resumeLessonId, saved, { feePaise }] = await Promise.all([
    viewer.hasAccess ? getResumeLessonId(viewer.userId, course.lessons) : null,
    isSaved(viewer.userId, { courseId: course.id }),
    getPaymentSettings(),
  ]);

  return (
    <main className="mx-auto grid w-full max-w-[1280px] grid-cols-1 items-start gap-gutter-lg px-gutter-md py-gutter-md pb-28 md:px-gutter-lg md:py-gutter-lg lg:grid-cols-12 lg:gap-gutter-xl lg:pb-gutter-lg">
      <div className="flex flex-col gap-gutter-lg lg:col-span-8">
        <TapLink
          href="/"
          className="inline-flex w-fit items-center gap-gutter-xs font-label text-label-lg text-on-surface-variant hover:text-on-surface"
        >
          <Icon name="arrow_back" className="text-title-md" />
          Discover
        </TapLink>

        <Thumbnail path={course.thumbnailPath} alt={course.title} className="rounded-md" />

        <div className="flex flex-col gap-gutter-sm">
          <div className="flex items-start justify-between gap-gutter-md">
            <h1 className="font-headline text-headline-md text-on-surface md:text-headline-lg">
              {course.title}
            </h1>
            <SaveButton courseId={course.id} initialSaved={saved} />
          </div>
          {course.description && (
            <p className="max-w-prose text-pretty font-body text-body-md text-on-surface-variant">
              {course.description}
            </p>
          )}
          <ul className="flex flex-wrap gap-gutter-sm pt-gutter-xs">
            {[
              { icon: "play_circle", text: lessonCountLabel(course.lessonCount) },
              { icon: "schedule", text: `${formatDuration(course.durationSeconds)} Video` },
              { icon: "workspace_premium", text: "Certificate" },
            ].map((stat) => (
              <li
                key={stat.icon}
                className="flex items-center gap-gutter-sm rounded-md bg-surface-container-low px-gutter-md py-gutter-sm"
              >
                <Icon name={stat.icon} className="text-title-md text-primary" />
                <span className="font-label text-label-md tabular-nums text-on-surface">
                  {stat.text}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <section className="flex flex-col gap-gutter-sm">
          <h2 className="font-headline text-headline-sm text-on-surface">Course Curriculum</h2>
          <ol
            aria-label="Lessons"
            className="divide-y divide-outline-variant overflow-hidden rounded-md border border-outline-variant"
          >
            {course.lessons.map((lesson) => (
              <li key={lesson.id}>
                <TapLink
                  href={`/courses/${course.slug}/lessons/${lesson.id}`}
                  className="flex items-center justify-between gap-gutter-md p-gutter-md hover:bg-surface-container-low"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-title text-title-sm text-on-surface md:text-title-md">
                      {lesson.number}. {lesson.title}
                    </p>
                    <p className="font-mono text-mono-sm tabular-nums text-on-surface-variant">
                      {formatClock(lesson.durationSeconds)}
                    </p>
                  </div>
                  {viewer.hasAccess ? (
                    <Icon name="play_circle" className="text-title-md text-primary" />
                  ) : lesson.isFreePreview ? (
                    <Badge tone="success">Free Preview</Badge>
                  ) : (
                    <Icon name="lock" label="Locked" className="text-title-md text-on-surface-variant" />
                  )}
                </TapLink>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <section
        aria-label="Platform access"
        className="fixed inset-x-0 bottom-14 z-30 flex items-center justify-between gap-gutter-md border-t border-outline-variant bg-surface px-gutter-md py-gutter-sm md:bottom-0 md:left-20 lg:static lg:col-span-4 lg:flex-col lg:items-stretch lg:justify-start lg:gap-gutter-md lg:rounded-md lg:border lg:p-gutter-lg lg:sticky lg:top-20"
      >
        {viewer.hasAccess ? (
          <>
            <div>
              <p className="font-headline text-headline-sm text-on-surface lg:text-headline-md">
                You have full access
              </p>
              <p className="font-body text-body-sm text-on-surface-variant">
                Every course and material is unlocked.
              </p>
            </div>
            {resumeLessonId && (
              <ButtonLink
                href={`/courses/${course.slug}/lessons/${resumeLessonId}`}
                className="lg:w-full"
              >
                Continue
              </ButtonLink>
            )}
          </>
        ) : (
          <>
            <div>
              <p className="font-headline text-headline-sm tabular-nums text-on-surface lg:text-display-lg">
                {formatInr(feePaise)}
              </p>
              <p className="font-body text-body-sm text-on-surface-variant">
                Single platform fee
                <span className="hidden lg:inline"> • Unlocks all courses &amp; materials</span>
              </p>
            </div>
            <ButtonLink href="/checkout" className="flex-1 lg:flex-none lg:w-full">
              Unlock All Materials
            </ButtonLink>
          </>
        )}
        <div className="hidden flex-col gap-gutter-sm border-t border-outline-variant pt-gutter-sm lg:flex">
          <h2 className="font-title text-title-sm text-on-surface">Platform access includes:</h2>
          <ul className="flex flex-col gap-gutter-xs text-on-surface-variant">
            {INCLUDES.map((item) => (
              <li key={item.icon} className="flex items-center gap-gutter-sm">
                <Icon name={item.icon} className="text-title-md text-primary" />
                <span className="font-body text-body-md">{item.text}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </main>
  );
}
