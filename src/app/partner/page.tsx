import { Avatar } from "@/components/partner/Avatar";
import { CourseShareCard } from "@/components/partner/CourseShareCard";
import { EventRow, SectionTitle, Stats } from "@/components/partner/parts";
import { CopyLink, ShareLink } from "@/components/partner/Share";
import { courses, inviteLink, isActive, latestActivity, learners, partner, total } from "@/lib/partner-demo";

/** Home: the affiliate's link first, then how it is going, what to share and what learners did. */
export default function PartnerHomePage() {
  return (
    <main className="max-w-[1280px] pb-gutter-xl md:pl-gutter-sm md:pr-gutter-lg">
      <div className="flex items-center gap-gutter-md px-3 pb-gutter-md pt-3 md:gap-gutter-lg md:px-gutter-sm">
        <Avatar name={partner.name} photo={partner.photo} className="h-18 w-18 text-[30px] md:h-28 md:w-28" />
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] font-bold leading-7 text-on-surface md:text-[32px] md:leading-10">{partner.name}</h1>
          <p className="truncate text-body-sm text-on-surface-variant md:text-body-md">{inviteLink.url}</p>
          <div className="mt-3 hidden gap-gutter-sm md:flex">
            <InviteButtons />
          </div>
        </div>
      </div>
      <div className="flex gap-gutter-sm px-3 pb-gutter-md md:hidden">
        <InviteButtons />
      </div>

      <Stats
        items={[
          { label: "Learners", value: learners.length },
          { label: "Active this week", value: learners.filter(isActive).length },
          { label: "Clicks, last 28 days", value: total("clicks", 28) },
          { label: "Sign-ups, last 28 days", value: total("signups", 28) },
        ]}
      />

      <SectionTitle more={{ href: "/partner/courses", label: "See all" }}>Share a course</SectionTitle>
      <div className="flex gap-3 overflow-x-auto px-3 [scrollbar-width:none] md:grid md:grid-cols-3 md:gap-gutter-md md:px-gutter-sm">
        {courses.map((course) => (
          <CourseShareCard key={course.slug} course={course} className="w-[270px] shrink-0 md:w-auto" />
        ))}
      </div>

      <div className="max-w-[860px]">
        <SectionTitle more={{ href: "/partner/learners", label: "All learners" }}>What your learners did</SectionTitle>
        {latestActivity(7).map((event) => (
          <EventRow key={`${event.learner.id}-${event.hours}`} event={event} />
        ))}
      </div>
    </main>
  );
}

function InviteButtons() {
  return (
    <>
      <ShareLink look="primary" title="Learn with me on Cannalogic" url={inviteLink.url}>
        Invite learners
      </ShareLink>
      <CopyLink url={inviteLink.url} />
    </>
  );
}
