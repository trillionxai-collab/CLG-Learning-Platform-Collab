import { notFound } from "next/navigation";
import { AutoplaySwitch } from "@/components/course/AutoplaySwitch";
import { LessonInfo } from "@/components/course/LessonInfo";
import { LessonList, type LessonListItem } from "@/components/course/LessonList";
import { LessonPlayer } from "@/components/course/LessonPlayer";
import { ResourceRow } from "@/components/course/ResourceRow";
import { UnlockProvider } from "@/components/course/UnlockModal";
import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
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
import { formatBytes } from "@/lib/format";
import { getCourseCertificateId, isSaved } from "@/lib/library";
import { formatInr } from "@/lib/money";
import { getPaymentSettings } from "@/lib/payments";
import { lessonPercent } from "@/lib/progress";
import { resumePoint, type EndLesson } from "@/lib/watch-end";

const RESOURCE_TYPE_LABEL: Record<string, string> = {
  pdf: "PDF",
  poster: "Poster",
  worksheet: "Worksheet",
  audio: "Audio",
};

export default async function WatchLessonPage({
  params,
  searchParams,
}: PageProps<"/courses/[slug]/lessons/[lessonId]">) {
  const { slug, lessonId } = await params;
  // From "lessons left to get your certificate": open at the part not watched.
  const missingPart = (await searchParams).part === "missing";
  const [viewer, course] = await Promise.all([getViewer(), getPublishedCourse(slug)]);
  if (!course) notFound();
  const lesson = course.lessons.find((l) => l.id === lessonId);
  if (!lesson) notFound();

  // The playlist only holds published lessons of a published course.
  const canWatch = canWatchLesson(viewer, { status: "published", is_free_preview: lesson.isFreePreview });

  const [progress, resources, embedUrl, saved, credentialId, { feePaise }] = await Promise.all([
    getLessonProgress(
      viewer.userId,
      course.lessons.map((l) => l.id),
    ),
    getCourseResources(course.id),
    // Locked lessons never reach the signing code, so no embed URL (and no
    // video id) exists anywhere in the response.
    canWatch ? getLessonVideoId(lesson.id).then((videoId) => signEmbedUrl(videoId, 3600, { autoplay: true })) : null,
    isSaved(viewer.userId, { lessonId: lesson.id }),
    getCourseCertificateId(viewer.userId, course.id),
    getPaymentSettings(),
  ]);

  const progressOf = new Map(progress.map((p) => [p.lessonId, p]));
  const seen = progressOf.get(lesson.id);
  const resumeAt =
    missingPart && seen && !seen.completed ? seen.watchedUntil : resumePoint(seen, lesson.durationSeconds);
  const unlockLabel = `Unlock all for ${formatInr(feePaise)}`;

  const isLocked = (l: LessonItem) => !viewer.hasAccess && !l.isFreePreview;

  const endLesson = (l: LessonItem): EndLesson => ({
    id: l.id,
    number: l.number,
    title: l.title,
    locked: isLocked(l),
    done: progressOf.get(l.id)?.completed ?? false,
  });
  const listItem = (l: LessonItem): LessonListItem => {
    const seen = progressOf.get(l.id);
    return {
      id: l.id,
      number: l.number,
      title: l.title,
      durationSeconds: l.durationSeconds,
      thumbnailPath: l.thumbnailPath ?? course.thumbnailPath,
      state: isLocked(l) ? "locked" : l.id === lesson.id ? "current" : seen?.completed ? "watched" : "open",
      percent: seen ? (lessonPercent(seen.watchedUntil, l.durationSeconds, seen.completed) ?? 0) : 0,
    };
  };

  return (
    <UnlockProvider feePaise={feePaise}>
      {/* Phones: one column, with the video fixed under the top bar while the rest scrolls. */}
      <main className="mx-auto w-full max-w-[1720px] pb-gutter-xl lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:grid-rows-[auto_1fr] lg:gap-x-gutter-lg lg:px-gutter-lg lg:pt-3">
        <div className="relative z-[15] aspect-video bg-on-surface max-lg:portrait:sticky max-lg:portrait:top-12 lg:overflow-hidden lg:rounded-md md:max-lg:portrait:top-14">
          {embedUrl ? (
            <LessonPlayer
              key={`${lesson.id}-${missingPart}`}
              embedUrl={embedUrl}
              resumeAt={resumeAt}
              lesson={endLesson(lesson)}
              durationSeconds={lesson.durationSeconds}
              lessons={course.lessons.map(endLesson)}
              courseSlug={course.slug}
              courseTitle={course.title}
              credentialId={credentialId}
            />
          ) : (
            <Thumbnail path={course.thumbnailPath} alt="" className="h-full">
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-gutter-sm bg-on-surface/70 p-gutter-md text-center text-surface">
                <Icon name="lock" />
                <p className="font-title text-title-md">This lesson is part of the All-Access Pass</p>
                <ButtonLink href="/checkout">{unlockLabel}</ButtonLink>
              </div>
            </Thumbnail>
          )}
        </div>

        <div className="flex min-w-0 flex-col">
          <LessonInfo
            key={lesson.id}
            lesson={lesson}
            course={course}
            saved={saved}
            resources={
              resources.length === 0 ? (
                <p className="px-gutter-md py-gutter-sm font-body text-body-md text-on-surface-variant">
                  No resources for this course yet.
                </p>
              ) : (
                <ul aria-label="Resources">
                  {resources.map((r) => (
                    <ResourceRow
                      key={r.id}
                      id={r.id}
                      title={r.title}
                      type={r.type}
                      meta={`${RESOURCE_TYPE_LABEL[r.type] ?? r.type} · ${formatBytes(r.sizeBytes)}`}
                      hasAccess={viewer.hasAccess}
                      allowDownload={r.allowDownload}
                    />
                  ))}
                </ul>
              )
            }
          />
          {embedUrl && !viewer.hasAccess && (
            <ButtonLink href="/checkout" className="mx-3 mt-gutter-md lg:mx-0 lg:self-start">
              {unlockLabel}
            </ButtonLink>
          )}
        </div>

        <aside className="mt-gutter-md min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-0">
          <LessonList courseSlug={course.slug} lessons={course.lessons.map(listItem)} headerEnd={<AutoplaySwitch />} />
        </aside>
      </main>
    </UnlockProvider>
  );
}
