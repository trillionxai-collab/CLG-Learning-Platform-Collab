import { notFound } from "next/navigation";
import { LearnerRow, Picture, SectionTitle, Stats } from "@/components/partner/parts";
import { CopyLink, ShareLink } from "@/components/partner/Share";
import { BackHeader } from "@/components/ui/BackHeader";
import { ChipNav } from "@/components/ui/Chip";
import { Icon } from "@/components/ui/Icon";
import { timeAgo } from "@/lib/format";
import { ago, ALL_DAYS, findLink, hasStarted, learners, plural, total } from "@/lib/partner-demo";

const FILTERS = [
  { key: "all", label: "Signed up" },
  { key: "started", label: "Started a course" },
  { key: "waiting", label: "Not started" },
];

/** Who came from one link. People who did not sign up have no name, so they are only counted. */
export default async function PartnerLinkPage({ params, searchParams }: PageProps<"/partner/tracking/[id]">) {
  const link = findLink((await params).id);
  if (!link) notFound();
  const { show } = await searchParams;
  const filter = FILTERS.find((f) => f.key === show)?.key ?? "all";
  const people = learners.filter((l) => l.link === link.id).sort((a, b) => a.joinedDays - b.joinedDays);
  const test = (key: string) => people.filter((l) => key === "all" || hasStarted(l) === (key === "started"));
  const clicks = total("clicks", ALL_DAYS, link);

  return (
    <main className="max-w-[860px] pb-gutter-xl md:pl-gutter-sm md:pr-gutter-lg">
      <BackHeader title="Link" href="/partner/tracking" />
      <div className="flex items-center gap-3 px-3 pb-gutter-md pt-gutter-sm md:gap-gutter-lg md:px-gutter-sm">
        {link.picture && <Picture src={link.picture} className="w-32 md:w-56 md:rounded-md" />}
        <div className="min-w-0">
          <h2 className="text-[18px] font-bold leading-6 text-on-surface md:text-[24px] md:leading-8">{link.title}</h2>
          <p className="text-body-sm text-on-surface-variant wrap-anywhere md:text-body-md">{link.url}</p>
          <div className="mt-3 hidden gap-gutter-sm md:flex">
            <ShareLink look="primary" title={link.title} url={link.url} />
            <CopyLink url={link.url} />
          </div>
        </div>
      </div>
      <div className="flex gap-gutter-sm px-3 pb-gutter-md md:hidden">
        <ShareLink look="primary" title={link.title} url={link.url} />
        <CopyLink url={link.url} />
      </div>

      <Stats
        items={[
          { label: "Clicks", value: clicks },
          { label: "Signed up", value: people.length },
          { label: "Started a course", value: people.filter(hasStarted).length },
          { label: "Clicks that signed up", value: `${Math.round((people.length / Math.max(1, clicks)) * 100)}%` },
        ]}
      />

      <SectionTitle>People from this link</SectionTitle>
      <ChipNav
        label="People filter"
        chips={FILTERS.map((f) => ({
          href: `/partner/tracking/${link.id}${f.key === "all" ? "" : `?show=${f.key}`}`,
          label: `${f.label} (${test(f.key).length})`,
          active: f.key === filter,
        }))}
      />
      {test(filter).length === 0 && (
        <p className="py-gutter-lg text-center text-body-md text-on-surface-variant">Nobody here yet</p>
      )}
      {test(filter).map((learner) => (
        <LearnerRow
          key={learner.id}
          learner={learner}
          end={
            <span className="shrink-0 text-right text-body-sm text-on-surface-variant">
              Joined
              <br />
              {timeAgo(ago(learner.joinedDays * 24))}
            </span>
          }
        />
      ))}
      {filter === "all" && clicks > people.length && (
        <div className="flex items-center gap-3 px-3 py-2.5 text-on-surface-variant md:px-gutter-sm">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-container md:h-12 md:w-12">
            <Icon name="person" />
          </span>
          <p className="text-body-md">
            {plural(clicks - people.length, "more click")} from people who have not signed up
          </p>
        </div>
      )}
    </main>
  );
}
