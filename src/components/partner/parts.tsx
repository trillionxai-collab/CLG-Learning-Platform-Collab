import type { ReactNode } from "react";
import { TapLink } from "@/components/ui/TapLink";
import { timeAgo } from "@/lib/format";
import { ago, isNew, learnerSummary, type DemoEvent, type DemoLearner } from "@/lib/partner-demo";
import { Avatar } from "./Avatar";

/** Small pieces the affiliate pages share. */

export function PageTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-gutter-md px-3 pb-gutter-sm pt-gutter-sm md:px-gutter-sm md:pt-gutter-xs">
      <h1 className="text-[22px] font-bold leading-7 text-on-surface md:text-[28px] md:leading-9">{children}</h1>
      {action}
    </div>
  );
}

export function SectionTitle({ children, more }: { children: string; more?: { href: string; label: string } }) {
  return (
    <div className="flex items-center justify-between gap-gutter-md px-3 pb-gutter-sm pt-gutter-lg md:px-gutter-sm">
      <h2 className="text-[18px] font-bold leading-6 text-on-surface md:text-[20px] md:leading-7">{children}</h2>
      {more && (
        <TapLink
          href={more.href}
          className="-mr-gutter-sm shrink-0 rounded-full px-3 py-1.5 font-label text-label-lg text-primary hover:bg-primary-container"
        >
          {more.label}
        </TapLink>
      )}
    </div>
  );
}

/** Plain numbers with a small line under each. */
export function Stats({ items }: { items: Array<{ label: string; value: string | number }> }) {
  return (
    <dl className="grid grid-cols-2 gap-x-gutter-md gap-y-gutter-md px-3 py-gutter-sm md:flex md:gap-14 md:px-gutter-sm">
      {items.map((item) => (
        <div key={item.label} className="flex flex-col-reverse">
          <dt className="text-body-sm text-on-surface-variant md:text-body-md">{item.label}</dt>
          <dd className="text-[26px] font-bold leading-8 text-on-surface md:text-[32px] md:leading-10">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

const personRow =
  "flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-surface-container md:rounded-md md:px-gutter-sm";

export function LearnerRow({ learner, end }: { learner: DemoLearner; end?: ReactNode }) {
  return (
    <TapLink href={`/partner/learners/${learner.id}`} className={personRow}>
      <Avatar name={learner.name} photo={learner.photo} className="h-11 w-11 text-[20px] md:h-12 md:w-12" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-gutter-sm">
          <span className="truncate text-[15px] font-medium leading-5 text-on-surface">{learner.name}</span>
          {isNew(learner) && (
            <span className="shrink-0 rounded-sm bg-primary-container px-1.5 text-[11px] font-medium leading-4 text-on-primary-container">
              New
            </span>
          )}
        </span>
        <span className="line-clamp-1 text-body-sm tabular-nums text-on-surface-variant md:text-body-md">
          {learnerSummary(learner)}
        </span>
      </span>
      {end ?? (
        <span className="shrink-0 text-right text-body-sm text-on-surface-variant md:text-body-md">
          {timeAgo(ago(learner.seenHours))}
        </span>
      )}
    </TapLink>
  );
}

/** One thing a learner did, like a line in YouTube's notifications. */
export function EventRow({ event }: { event: DemoEvent }) {
  return (
    <TapLink href={`/partner/learners/${event.learner.id}`} className={personRow}>
      <Avatar name={event.learner.name} photo={event.learner.photo} className="h-10 w-10 self-start text-[18px]" />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-body-md text-on-surface">
          <b className="font-medium">{event.learner.name}</b> {event.text}
        </span>
        <span className="line-clamp-1 text-body-sm text-on-surface-variant">
          {event.detail} · {timeAgo(ago(event.hours))}
        </span>
      </span>
      {event.picture && <Picture src={event.picture} />}
    </TapLink>
  );
}

export function Picture({ src, className = "w-20" }: { src: string; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className={`aspect-video shrink-0 rounded object-cover ${className}`} />
  );
}

