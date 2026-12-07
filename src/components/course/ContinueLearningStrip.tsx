import { ButtonLink } from "@/components/ui/Button";
import { Thumbnail } from "@/components/ui/Thumbnail";
import type { ContinueLearning } from "@/lib/catalog";

/** Resume strip on Discover. The page renders it only when there is progress. */
export function ContinueLearningStrip({ item }: { item: ContinueLearning }) {
  return (
    <section
      aria-labelledby="continue-learning-label"
      className="flex items-center justify-between gap-gutter-md rounded-md border border-outline-variant bg-surface-container-low p-gutter-sm md:p-gutter-md"
    >
      <div className="flex min-w-0 items-center gap-gutter-md">
        <Thumbnail
          path={item.thumbnailPath}
          alt=""
          className="w-24 shrink-0 rounded-sm md:w-32"
        >
          <div className="absolute inset-x-0 bottom-0 h-1 bg-surface-container-high">
            <div className="h-full bg-primary" style={{ width: `${item.percent}%` }} />
          </div>
        </Thumbnail>
        <div className="min-w-0">
          <h2 id="continue-learning-label" className="font-label text-label-md text-primary">
            Continue Learning
          </h2>
          <p className="truncate font-title text-title-sm text-on-surface md:text-title-md">
            {item.lessonTitle}
          </p>
          <p className="font-body text-body-sm tabular-nums text-on-surface-variant">
            Lesson {item.lessonNumber} of {item.lessonTotal} • {item.percent}%
          </p>
        </div>
      </div>
      <ButtonLink
        href={`/courses/${item.courseSlug}/lessons/${item.lessonId}`}
        className="shrink-0 !py-gutter-xs"
      >
        Resume
      </ButtonLink>
    </section>
  );
}
