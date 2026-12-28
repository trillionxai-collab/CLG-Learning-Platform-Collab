import { notFound } from "next/navigation";
import { MediaRow } from "@/components/course/MediaRow";
import { DemoPlayer } from "@/components/partner/DemoPlayer";
import { CopyLink, ShareLink } from "@/components/partner/Share";
import { Icon } from "@/components/ui/Icon";
import { TapLink } from "@/components/ui/TapLink";
import { formatClock, formatDuration, lessonsLabel } from "@/lib/format";
import { courseSeconds, courseUrl, findCourse, findLink, linkLine } from "@/lib/partner-demo";

/** The learner's video page, with the affiliate's own link for the course and for each lesson. */
export default async function PartnerCoursePage({ params, searchParams }: PageProps<"/partner/courses/[slug]">) {
  const course = findCourse((await params).slug);
  const link = course && findLink(course.slug);
  if (!course || !link) notFound();
  const wanted = Number((await searchParams).lesson);
  const lesson = course.lessons.find((l) => l.number === wanted) ?? course.lessons[0];
  const name = `${lesson.number}. ${lesson.title}`;
  const url = courseUrl(course.slug, lesson.number);

  return (
    <main className="mx-auto w-full max-w-[1720px] pb-gutter-xl lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-[auto_1fr] lg:gap-x-gutter-lg lg:px-gutter-lg lg:pt-3">
      <div className="relative z-[15] aspect-video overflow-hidden bg-on-surface max-lg:portrait:sticky max-lg:portrait:top-12 lg:rounded-md md:max-lg:portrait:top-14">
        <DemoPlayer key={lesson.number} picture={lesson.picture} title={lesson.title} seconds={lesson.seconds} />
      </div>

      <div className="flex min-w-0 flex-col gap-3 px-3 pt-3 lg:px-0">
        <div>
          <h1 className="text-[18px] font-bold leading-6 text-on-surface lg:text-[20px] lg:leading-7">{name}</h1>
          <p className="mt-gutter-xs text-body-sm tabular-nums text-on-surface-variant lg:text-[14px] lg:leading-5">
            {course.title} · Lesson {lesson.number} of {course.lessons.length}
          </p>
        </div>
        <div className="flex gap-gutter-sm overflow-x-auto [scrollbar-width:none]">
          <ShareLink look="primary" title={lesson.title} url={url}>
            Share lesson
          </ShareLink>
          <CopyLink url={url} />
          <ShareLink title={course.title} url={link.url}>
            Share course
          </ShareLink>
        </div>
        <div className="rounded-md bg-surface-container p-3 text-body-md text-on-surface">
          <p className="font-medium tabular-nums">
            {linkLine(link)} from your course link{" "}
            <TapLink href={`/partner/tracking/${link.id}`} className="whitespace-nowrap rounded-sm px-gutter-xs text-primary">
              See who
            </TapLink>
          </p>
          <p className="mt-gutter-xs">{course.about}</p>
        </div>
      </div>

      <aside className="mt-gutter-md min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-0">
        <div className="flex items-center justify-between px-3 pb-gutter-xs lg:px-gutter-sm">
          <div>
            <h2 className="text-[18px] font-bold leading-6 text-on-surface">Lessons</h2>
            <p className="text-body-sm text-on-surface-variant">
              {lessonsLabel(course.lessons.length)} · {formatDuration(courseSeconds(course))}
            </p>
          </div>
          <TapLink
            href="/partner/courses"
            className="flex items-center gap-gutter-xs rounded-full px-3 py-1.5 text-label-lg font-medium text-primary hover:bg-primary-container"
          >
            <Icon name="arrow_back" size={18} />
            All courses
          </TapLink>
        </div>
        {course.lessons.map((l) => (
          <MediaRow
            key={l.number}
            href={`/partner/courses/${course.slug}?lesson=${l.number}`}
            title={`${l.number}. ${l.title}`}
            meta={l.number <= course.watched ? "Watched" : undefined}
            thumbnailPath={l.picture}
            badge={formatClock(l.seconds)}
            percent={l.number <= course.watched ? 100 : 0}
            active={l === lesson}
            action={<ShareLink look="icon" title={l.title} url={courseUrl(course.slug, l.number)} />}
          />
        ))}
      </aside>
    </main>
  );
}
