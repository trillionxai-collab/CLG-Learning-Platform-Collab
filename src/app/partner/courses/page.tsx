import { CourseShareCard } from "@/components/partner/CourseShareCard";
import { PageTitle } from "@/components/partner/parts";
import { ShareLink } from "@/components/partner/Share";
import { PictureBadge } from "@/components/course/MediaRow";
import { ChipNav } from "@/components/ui/Chip";
import { Icon } from "@/components/ui/Icon";
import { Thumbnail } from "@/components/ui/Thumbnail";
import { courses, inviteLink, materials } from "@/lib/partner-demo";

const TABS = [
  { key: "all", label: "All courses" },
  { key: "mine", label: "My learning" },
  { key: "material", label: "Posters and status" },
];
const grid = "grid gap-y-gutter-lg px-3 pt-gutter-xs sm:grid-cols-2 sm:gap-x-gutter-md md:gap-y-9 md:px-gutter-sm lg:grid-cols-3";

export default async function PartnerCoursesPage({ searchParams }: PageProps<"/partner/courses">) {
  const { tab } = await searchParams;
  const open = TABS.find((t) => t.key === tab)?.key ?? "all";

  return (
    <main className="max-w-[1280px] pb-gutter-xl md:pl-gutter-sm md:pr-gutter-lg">
      <PageTitle>Courses</PageTitle>
      <ChipNav
        label="Courses filter"
        chips={TABS.map((t) => ({
          href: t.key === "all" ? "/partner/courses" : `/partner/courses?tab=${t.key}`,
          label: t.label,
          active: t.key === open,
        }))}
      />
      {open === "material" ? (
        <section aria-label="Posters and status pictures" className={grid}>
          {materials.map((item) => (
            <article key={item.file}>
              <Thumbnail path={item.file} alt="" className="rounded-md">
                <PictureBadge>{item.type}</PictureBadge>
              </Thumbnail>
              <h2 className="pt-2.5 font-title text-title-md text-on-surface">{item.title}</h2>
              <div className="flex gap-gutter-sm pt-gutter-sm">
                <a
                  href={item.file}
                  download
                  className="tap inline-flex items-center gap-1.5 rounded-full bg-surface-container px-3.5 py-2 text-label-lg font-medium text-on-surface hover:bg-surface-container-high"
                >
                  <Icon name="download" size={20} />
                  Download
                </a>
                <ShareLink title={item.title} url={inviteLink.url} />
              </div>
            </article>
          ))}
        </section>
      ) : (
        <section aria-label="Courses" className={grid}>
          {courses
            .filter((c) => open === "all" || c.watched > 0)
            .map((course) => (
              <CourseShareCard key={course.slug} course={course} />
            ))}
        </section>
      )}
    </main>
  );
}
