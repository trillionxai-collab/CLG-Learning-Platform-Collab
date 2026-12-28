import { LearnerRow, PageTitle } from "@/components/partner/parts";
import { ShareLink } from "@/components/partner/Share";
import { ChipNav } from "@/components/ui/Chip";
import { inviteLink, isActive, isNew, learners, type DemoLearner } from "@/lib/partner-demo";

const FILTERS: Array<{ key: string; label: string; test: (l: DemoLearner) => boolean }> = [
  { key: "all", label: "All", test: () => true },
  { key: "active", label: "Active this week", test: isActive },
  { key: "new", label: "New", test: isNew },
  { key: "inactive", label: "Inactive", test: (l) => !isActive(l) },
];

export default async function PartnerLearnersPage({ searchParams }: PageProps<"/partner/learners">) {
  const { show, q } = await searchParams;
  const search = typeof q === "string" ? q.trim() : "";
  const filter = FILTERS.find((f) => f.key === show) ?? FILTERS[0];
  const found = learners.filter((l) => l.name.toLowerCase().includes(search.toLowerCase()));
  const visible = found.filter(filter.test).sort((a, b) => a.seenHours - b.seenHours);
  const href = (key: string) => {
    const query = new URLSearchParams({ ...(key !== "all" && { show: key }), ...(search && { q: search }) });
    return `/partner/learners${query.size ? `?${query}` : ""}`;
  };

  return (
    <main className="max-w-[860px] pb-gutter-xl md:pl-gutter-sm md:pr-gutter-lg">
      <PageTitle
        action={
          <ShareLink look="primary" title="Learn with me on Cannalogic" url={inviteLink.url}>
            Invite
          </ShareLink>
        }
      >
        Learners
      </PageTitle>
      <ChipNav
        label="Learner filter"
        chips={FILTERS.map((f) => ({
          href: href(f.key),
          label: `${f.label} (${found.filter(f.test).length})`,
          active: f === filter,
        }))}
      />
      {visible.length === 0 ? (
        <p className="py-gutter-xl text-center text-body-md text-on-surface-variant">No learners found</p>
      ) : (
        <section aria-label="Learners" className="pt-gutter-xs">
          <p className="px-3 pb-gutter-xs text-right text-body-sm text-on-surface-variant md:px-gutter-sm">Last seen</p>
          {visible.map((learner) => (
            <LearnerRow key={learner.id} learner={learner} />
          ))}
        </section>
      )}
    </main>
  );
}
