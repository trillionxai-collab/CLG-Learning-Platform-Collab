import { PictureBadge } from "@/components/course/MediaRow";
import { ProgressLine } from "@/components/ui/ProgressLine";
import { TapLink } from "@/components/ui/TapLink";
import { Thumbnail } from "@/components/ui/Thumbnail";
import { courseLine, courseUrl, findLink, linkLine, type DemoCourse } from "@/lib/partner-demo";
import { ShareLink } from "./Share";

/** A course as on Discover, with what the affiliate's link brought and a Share button. */
export function CourseShareCard({ course, className = "" }: { course: DemoCourse; className?: string }) {
  const link = findLink(course.slug);
  return (
    <article className={`relative ${className}`}>
      <Thumbnail path={course.picture} alt="" className="rounded-md">
        <PictureBadge>{courseLine(course)}</PictureBadge>
        {course.watched > 0 && <ProgressLine percent={(course.watched / course.lessons.length) * 100} />}
      </Thumbnail>
      <div className="flex items-start gap-gutter-sm pt-2.5">
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 font-title text-title-md text-on-surface">{course.title}</h3>
          <p className="text-body-sm tabular-nums text-on-surface-variant md:text-[14px] md:leading-5">
            {link && linkLine(link)}
          </p>
        </div>
        <div className="relative z-10 -mr-1 -mt-1.5 shrink-0">
          <ShareLink look="icon" title={course.title} url={courseUrl(course.slug)} />
        </div>
      </div>
      <TapLink href={`/partner/courses/${course.slug}`} aria-label={course.title} className="absolute inset-0 rounded-md" />
    </article>
  );
}
