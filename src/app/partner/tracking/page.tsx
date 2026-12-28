import { PageTitle, Picture, SectionTitle } from "@/components/partner/parts";
import { ShareLink } from "@/components/partner/Share";
import { TrendChart } from "@/components/partner/TrendChart";
import { ChipNav } from "@/components/ui/Chip";
import { Icon } from "@/components/ui/Icon";
import { TapLink } from "@/components/ui/TapLink";
import { ALL_DAYS, chartPoints, linkLine, links, plural, total, type Metric } from "@/lib/partner-demo";

const PERIODS = [
  { days: 7, label: "Last 7 days", text: "in the last 7 days" },
  { days: 28, label: "Last 28 days", text: "in the last 28 days" },
  { days: ALL_DAYS, label: "All time", text: "so far" },
];
const METRICS: Array<{ key: Metric; label: string }> = [
  { key: "clicks", label: "Clicks" },
  { key: "signups", label: "Sign-ups" },
  { key: "started", label: "Started a course" },
];

/** How the affiliate's links are doing, laid out like YouTube Studio: a sentence, numbers that switch the chart, then each link. */
export default async function PartnerTrackingPage({ searchParams }: PageProps<"/partner/tracking">) {
  const params = await searchParams;
  const period = PERIODS.find((p) => String(p.days) === params.days) ?? PERIODS[1];
  const metric = METRICS.find((m) => m.key === params.show) ?? METRICS[0];
  const href = (days: number, show: Metric) => `/partner/tracking?days=${days}&show=${show}`;
  const sorted = links
    .map((link) => ({
      link,
      clicks: total("clicks", period.days, link),
      signups: total("signups", period.days, link),
      started: total("started", period.days, link),
    }))
    .sort((a, b) => b.clicks - a.clicks);

  return (
    <main className="max-w-[1080px] pb-gutter-xl md:pl-gutter-sm md:pr-gutter-lg">
      <PageTitle>Tracking</PageTitle>
      <ChipNav
        label="Time"
        chips={PERIODS.map((p) => ({ href: href(p.days, metric.key), label: p.label, active: p === period }))}
      />

      <p className="px-3 py-gutter-md text-[20px] font-bold leading-7 text-on-surface text-balance md:px-gutter-sm md:text-center md:text-[24px] md:leading-8">
        Your links brought {plural(total("signups", period.days), "new learner")} {period.text}
      </p>

      <nav aria-label="Show on the chart" className="grid grid-cols-3 border-b border-outline-variant px-3 md:px-gutter-sm">
        {METRICS.map((m) => {
          const active = m === metric;
          return (
            <TapLink
              key={m.key}
              href={href(period.days, m.key)}
              scroll={false}
              aria-current={active ? "true" : undefined}
              className={`-mb-px flex flex-col rounded-t border-b-[3px] px-gutter-xs py-3 text-center ${
                active ? "border-primary" : "border-transparent hover:bg-surface-container"
              }`}
            >
              <span className={`text-body-sm md:text-body-md ${active ? "text-on-surface" : "text-on-surface-variant"}`}>
                {m.label}
              </span>
              <span className="text-[24px] font-bold leading-8 text-on-surface md:text-[28px] md:leading-9">
                {total(m.key, period.days)}
              </span>
            </TapLink>
          );
        })}
      </nav>
      <TrendChart key={`${metric.key}-${period.days}`} name={metric.label} points={chartPoints(metric.key, period.days)} />

      <SectionTitle>Your links</SectionTitle>
      <div
        aria-hidden="true"
        className="hidden grid-cols-[minmax(0,1fr)_80px_80px_80px_96px] px-gutter-sm pb-gutter-xs text-right text-body-sm text-on-surface-variant md:grid"
      >
        <span />
        <span>Clicks</span>
        <span>Sign-ups</span>
        <span>Started</span>
        <span />
      </div>
      <ul>
        {sorted.map(({ link, clicks, signups, started }) => (
          <li
            key={link.id}
            className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center px-3 py-gutter-sm hover:bg-surface-container md:grid-cols-[minmax(0,1fr)_80px_80px_80px_96px] md:rounded-md md:px-gutter-sm"
          >
            <div className="flex min-w-0 items-center gap-3">
              {link.picture ? (
                <Picture src={link.picture} className="w-24 md:w-28" />
              ) : (
                <span className="flex aspect-video w-24 shrink-0 items-center justify-center rounded bg-primary-container text-primary md:w-28">
                  <Icon name="link" />
                </span>
              )}
              <div className="min-w-0">
                <h3 className="line-clamp-2 text-title-sm font-medium text-on-surface md:line-clamp-1 md:text-[15px]">{link.title}</h3>
                <p className="text-body-sm tabular-nums text-on-surface-variant md:hidden">{linkLine(link, period.days)}</p>
                <p className="hidden truncate text-body-sm text-on-surface-variant md:block">{link.url}</p>
              </div>
            </div>
            {[clicks, signups, started].map((value, i) => (
              <span key={i} className="hidden text-right text-body-md tabular-nums text-on-surface md:block">
                {value}
              </span>
            ))}
            <TapLink href={`/partner/tracking/${link.id}`} aria-label={link.title} className="absolute inset-0 md:rounded-md" />
            <div className="relative z-10 justify-self-end">
              <ShareLink look="icon" title={link.title} url={link.url} />
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
