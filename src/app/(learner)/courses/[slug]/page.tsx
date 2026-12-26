import { notFound, redirect } from "next/navigation";
import { ButtonLink } from "@/components/ui/Button";
import { getViewer } from "@/lib/access";
import { getLessonProgress, getPublishedCourse } from "@/lib/catalog";
import { entryLesson } from "@/lib/course-entry";

/**
 * A course has no page of its own: this address (old links, saved links)
 * forwards to the lesson that a tap on the course opens.
 */
export default async function CoursePage({ params }: PageProps<"/courses/[slug]">) {
  const { slug } = await params;
  const [viewer, course] = await Promise.all([getViewer(), getPublishedCourse(slug)]);
  if (!course) notFound();

  const progress = await getLessonProgress(
    viewer.userId,
    course.lessons.map((l) => l.id),
  );
  const done = new Set(progress.filter((p) => p.completed).map((p) => p.lessonId));
  const lesson = entryLesson(course.lessons, done, viewer.hasAccess);
  if (lesson) redirect(`/courses/${course.slug}/lessons/${lesson.id}`);

  return (
    <main className="flex flex-col items-center gap-gutter-sm px-gutter-md py-section text-center">
      <h1 className="font-headline text-headline-md text-on-surface">{course.title}</h1>
      <p className="font-body text-body-md text-on-surface-variant">Lessons are coming soon.</p>
      <ButtonLink href="/" className="mt-gutter-sm">
        Browse Courses
      </ButtonLink>
    </main>
  );
}
