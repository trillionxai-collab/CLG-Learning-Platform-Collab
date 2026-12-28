import { notFound } from "next/navigation";
import { MediaRow } from "@/components/course/MediaRow";
import { Avatar } from "@/components/partner/Avatar";
import { SectionTitle, Stats } from "@/components/partner/parts";
import { SendReminder } from "@/components/partner/Share";
import { BackHeader } from "@/components/ui/BackHeader";
import { Icon } from "@/components/ui/Icon";
import { TapLink } from "@/components/ui/TapLink";
import { formatDate, formatWatchTime, lessonsLabel, timeAgo } from "@/lib/format";
import {
  activity,
  ago,
  coursePercent,
  courseUrl,
  findCourse,
  findLearner,
  lessonsFinished,
  watchSeconds,
} from "@/lib/partner-demo";

export default async function PartnerLearnerPage({ params }: PageProps<"/partner/learners/[id]">) {
  const learner = findLearner((await params).id);
  if (!learner) notFound();
  const [first] = learner.name.split(" ");
  const [slug] = learner.progress[0] ?? ["reconnection-journey"];
  const message = `Hi ${first}, how is "${findCourse(slug)?.title}" going? You can carry on where you stopped: https://${courseUrl(slug)}`;

  return (
    <main className="max-w-[860px] pb-gutter-xl md:pl-gutter-sm md:pr-gutter-lg">
      <BackHeader title="Learner" href="/partner/learners" />
      <div className="flex items-center gap-gutter-md px-3 pb-gutter-md pt-gutter-sm md:gap-gutter-lg md:px-gutter-sm">
        <Avatar name={learner.name} photo={learner.photo} className="h-18 w-18 text-[30px] md:h-24 md:w-24 md:text-[40px]" />
        <div className="min-w-0">
          <h2 className="text-[22px] font-bold leading-7 text-on-surface md:text-[28px] md:leading-9">{learner.name}</h2>
          <p className="text-body-sm tabular-nums text-on-surface-variant md:text-body-md">
            {learner.phone} · Joined {formatDate(ago(learner.joinedDays * 24))}
          </p>
          <p className="text-body-sm text-on-surface-variant md:text-body-md">
            Last seen {timeAgo(ago(learner.seenHours)).replace("Yesterday", "yesterday")}
          </p>
        </div>
      </div>
      <div className="flex gap-gutter-sm px-3 pb-gutter-sm md:px-gutter-sm">
        <SendReminder name={first} message={message} />
        <TapLink
          href="/partner/courses"
          className="inline-flex items-center gap-1.5 rounded-full bg-surface-container px-3.5 py-2 text-label-lg font-medium text-on-surface hover:bg-surface-container-high"
        >
          <Icon name="video_library" size={20} />
          Share a course
        </TapLink>
      </div>

      <Stats
        items={[
          { label: "Watch time", value: formatWatchTime(watchSeconds(learner)) },
          { label: "Lessons finished", value: lessonsFinished(learner) },
        ]}
      />

      <SectionTitle>Courses</SectionTitle>
      {learner.progress.length === 0 ? (
        <p className="px-3 text-body-md text-on-surface-variant md:px-gutter-sm">
          {first} has not started a course yet. A short message often helps.
        </p>
      ) : (
        learner.progress.map(([courseSlug, done]) => {
          const course = findCourse(courseSlug)!;
          const percent = coursePercent(courseSlug, done);
          return (
            <MediaRow
              key={courseSlug}
              href={`/partner/courses/${courseSlug}`}
              title={course.title}
              meta={`${Math.floor(done)} of ${lessonsLabel(course.lessons.length)} finished · ${percent}%`}
              thumbnailPath={course.picture}
              percent={percent}
            />
          );
        })
      )}

      <SectionTitle>Activity</SectionTitle>
      <ol>
        {activity(learner).map((event) => (
          <li key={event.hours} className="flex items-start gap-gutter-md px-3 py-2.5 md:px-gutter-sm">
            <Icon name={event.icon} className="text-on-surface-variant" />
            <div className="min-w-0 flex-1">
              <p className="text-body-md font-medium text-on-surface first-letter:uppercase">{event.text}</p>
              <p className="text-body-sm text-on-surface-variant">{event.detail}</p>
            </div>
            <span className="shrink-0 text-body-sm text-on-surface-variant">{timeAgo(ago(event.hours))}</span>
          </li>
        ))}
      </ol>
    </main>
  );
}
