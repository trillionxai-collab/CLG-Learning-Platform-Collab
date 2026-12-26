import { notFound } from "next/navigation";
import { BunnyPlayer } from "@/components/course/BunnyPlayer";
import { LessonRow, type LessonRowState } from "@/components/course/LessonRow";
import { ResourceRow } from "@/components/course/ResourceRow";
import { SaveButton } from "@/components/course/SaveButton";
import { ShareButton } from "@/components/course/ShareButton";
import { UnlockModalProvider } from "@/components/course/UnlockModal";
import { WatchTabs } from "@/components/course/WatchTabs";
import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { TapLink } from "@/components/ui/TapLink";
import { Thumbnail } from "@/components/ui/Thumbnail";
import { canWatchLesson, getViewer } from "@/lib/access";
import { signEmbedUrl } from "@/lib/bunny";
import {
  getCourseResources,
  getLessonProgress,
  getLessonVideoId,
  getPublishedCourse,
  type LessonItem,
} from "@/lib/catalog";
import { formatBytes, lessonCountLabel } from "@/lib/format";
import { isSaved } from "@/lib/library";
import { formatInr } from "@/lib/money";
import { getPaymentSettings } from "@/lib/payments";
import { courseProgress } from "@/lib/progress";

const RESOURCE_TYPE_LABEL: Record<string, string> = {
  pdf: "PDF",
  poster: "Poster",
  worksheet: "Worksheet",
  audio: "Audio",
};

export default async function WatchLessonPage({
  params,
}: PageProps<"/courses/[slug]/lessons/[lessonId]">) {
  const { slug, lessonId } = await params;
  const [viewer, course] = await Promise.all([getViewer(), getPublishedCourse(slug)]);
  if (!course) notFound();
  const lesson = course.lessons.find((l) => l.id === lessonId);
  if (!lesson) notFound();

  // The playlist only holds published lessons of a published course.
  const canWatch = canWatchLesson(viewer, { status: "published", is_free_preview: lesson.isFreePreview });

  const [progress, resources, embedUrl, saved, { feePaise }] = await Promise.all([
    getLessonProgress(
      viewer.userId,
      course.lessons.map((l) => l.id),
    ),
    getCourseResources(course.id),
    // Locked lessons never reach the signing code, so no embed URL (and no
    // video id) exists anywhere in the response.
    canWatch ? getLessonVideoId(lesson.id).then((videoId) => signEmbedUrl(videoId)) : null,
    isSaved(viewer.userId, { lessonId: lesson.id }),
    getPaymentSettings(),
  ]);

  const completedIds = progress.filter((p) => p.completed).map((p) => p.lessonId);
  const summary = courseProgress(
    course.lessons.map((l) => l.id),
    completedIds,
  );
  const lastPosition = progress.find((p) => p.lessonId === lesson.id)?.lastPosition ?? 0;
  const resumeAt = lastPosition >= lesson.durationSeconds - 5 ? 0 : lastPosition;
  const lessonName = `${lesson.number}. ${lesson.title}`;

  const rowState = (l: LessonItem): LessonRowState => {
    if (l.id === lesson.id) return "current";
    if (completedIds.includes(l.id)) return "completed";
    if (viewer.hasAccess) return "open";
    return l.isFreePreview ? "free" : "locked";
  };

  return (
    <UnlockModalProvider initialItem={canWatch ? null : lessonName} feePaise={feePaise}>
      <main className="mx-auto grid w-full max-w-[1440px] grid-cols-1 items-start gap-gutter-lg px-gutter-md py-gutter-md md:px-gutter-lg lg:grid-cols-12">
        <section className="flex min-w-0 flex-col gap-gutter-md lg:col-span-8">
          {embedUrl ? (
            <BunnyPlayer
              key={lesson.id}
              embedUrl={embedUrl}
              lessonId={lesson.id}
              title={lessonName}
              durationSeconds={lesson.durationSeconds}
              resumeAt={resumeAt}
            />
          ) : (
            <Thumbnail path={course.thumbnailPath} alt="" className="rounded-md bg-on-surface">
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-gutter-sm bg-on-surface/70 p-gutter-md text-center text-surface">
                <Icon name="lock" className="text-display-lg" />
                <p className="font-title text-title-md">This lesson is part of the All-Access Pass</p>
                <ButtonLink href="/checkout">Unlock All ({formatInr(feePaise)})</ButtonLink>
              </div>
            </Thumbnail>
          )}

          <div className="flex flex-col gap-gutter-sm">
            <h1 className="font-headline text-headline-md text-on-surface">{lessonName}</h1>
            <div className="flex flex-wrap items-center justify-between gap-gutter-md">
              <TapLink
                href={`/courses/${course.slug}`}
                className="flex min-w-0 items-center gap-gutter-sm"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary">
                  <Icon name="eco" className="text-title-md" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-title text-title-md text-on-surface">
                    {course.title}
                  </span>
                  <span className="block font-body text-body-sm tabular-nums text-on-surface-variant">
                    {lessonCountLabel(course.lessonCount)}
                  </span>
                </span>
              </TapLink>
              <div className="flex items-center gap-gutter-sm">
                <SaveButton lessonId={lesson.id} initialSaved={saved} />
                <ShareButton />
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-gutter-xs rounded-md bg-surface-container-low p-gutter-md">
            <p className="font-title text-title-sm tabular-nums text-on-surface">
              Lesson {lesson.number} of {course.lessonCount}
            </p>
            {lesson.description && (
              <p className="max-w-prose text-pretty font-body text-body-md text-on-surface">
                {lesson.description}
              </p>
            )}
          </div>
        </section>

        <aside aria-label="Course" className="flex min-w-0 flex-col gap-gutter-sm lg:col-span-4">
          <div>
            <h2 className="font-title text-title-md text-on-surface">Course Playlist</h2>
            <p className="font-body text-body-sm tabular-nums text-on-surface-variant">
              {course.title} • {summary.completed} of {summary.total} complete
            </p>
          </div>
          <WatchTabs
            resourceCount={resources.length}
            playlist={
              <ol aria-label="Lessons" className="divide-y divide-outline-variant">
                {course.lessons.map((l) => (
                  <LessonRow
                    key={l.id}
                    href={`/courses/${course.slug}/lessons/${l.id}`}
                    number={l.number}
                    title={l.title}
                    durationSeconds={l.durationSeconds}
                    thumbnailPath={l.thumbnailPath}
                    state={rowState(l)}
                  />
                ))}
              </ol>
            }
            resources={
              resources.length === 0 ? (
                <p className="p-gutter-md font-body text-body-md text-on-surface-variant">
                  No resources for this course yet.
                </p>
              ) : (
                <ul aria-label="Resources" className="divide-y divide-outline-variant">
                  {resources.map((r) => (
                    <ResourceRow
                      key={r.id}
                      id={r.id}
                      title={r.title}
                      type={r.type}
                      meta={`${RESOURCE_TYPE_LABEL[r.type] ?? r.type} • ${formatBytes(r.sizeBytes)}`}
                      hasAccess={viewer.hasAccess}
                      allowDownload={r.allowDownload}
                    />
                  ))}
                </ul>
              )
            }
          />
        </aside>
      </main>
    </UnlockModalProvider>
  );
}
