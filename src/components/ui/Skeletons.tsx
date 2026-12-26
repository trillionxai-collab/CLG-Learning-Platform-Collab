import type { ReactNode } from "react";
import { BackHeader } from "@/components/ui/BackHeader";
import { SettingPage } from "@/components/profile/SettingPage";

/**
 * Grey placeholders, shown the moment a page is tapped (each page's
 * `loading.tsx`). They copy the outline of the page they stand in for, so
 * little moves when it arrives: change them together.
 */

function Bone({ className }: { className: string }) {
  return <div className={`rounded bg-surface-container ${className}`} />;
}

/** `page` names the page this stands in for; `scripts/time-clicks.mjs --check` reads it. */
function Frame({ page, className, children }: { page: string; className: string; children: ReactNode }) {
  return (
    <div role="status" aria-label="Loading" data-skeleton={page} className={`motion-safe:animate-pulse ${className}`}>
      {children}
    </div>
  );
}

function times(count: number, render: (index: number) => ReactNode) {
  return Array.from({ length: count }, (_, index) => render(index));
}

function Lines() {
  return (
    <div className="flex flex-1 flex-col gap-gutter-sm">
      <Bone className="h-4 w-3/4" />
      <Bone className="h-3 w-1/2" />
    </div>
  );
}

const adminPage = "flex flex-col gap-gutter-lg px-gutter-md py-gutter-lg md:px-gutter-lg";

function Chips() {
  return (
    <div className="flex gap-gutter-sm px-3 pb-3 pt-gutter-xs md:gap-3 md:px-gutter-sm md:pt-gutter-sm">
      <Bone className="h-8 w-11" />
      <Bone className="h-8 w-32" />
      <Bone className="h-8 w-28" />
    </div>
  );
}

/** Discover: filter chips and a grid of courses, edge to edge on phones. */
export function DiscoverSkeleton() {
  return (
    <Frame page="discover" className="md:pl-gutter-sm md:pr-gutter-lg">
      <Chips />
      <div className="md:grid md:grid-cols-2 md:gap-x-gutter-md md:gap-y-9 md:px-gutter-sm lg:grid-cols-3">
        {times(6, (i) => (
          <div key={i}>
            <Bone className="aspect-video !rounded-none md:!rounded-md" />
            <div className="flex px-3 pb-gutter-lg pt-3 md:px-gutter-xs md:pb-0">
              <Lines />
            </div>
          </div>
        ))}
      </div>
    </Frame>
  );
}

/** My Courses and Saved: a title, filter chips and compact rows. */
export function RowsSkeleton({ page }: { page: string }) {
  return (
    <Frame page={page} className="max-w-[860px] md:pl-gutter-sm md:pr-gutter-lg">
      <Bone className="mx-3 my-gutter-sm h-7 w-36 md:mx-gutter-sm md:mt-gutter-xs md:h-9" />
      <Chips />
      {times(4, (i) => (
        <div key={i} className="flex gap-3 px-3 py-gutter-sm md:px-gutter-sm md:py-1.5">
          <Bone className="aspect-video w-40 shrink-0 md:w-[246px] md:!rounded-md" />
          <Lines />
        </div>
      ))}
    </Frame>
  );
}

/** A lesson: the video, its title and buttons, and the list of lessons beside or under it. */
export function WatchSkeleton() {
  return (
    <Frame
      page="lesson"
      className="mx-auto w-full max-w-[1720px] lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-x-gutter-lg lg:px-gutter-lg lg:pt-3"
    >
      <div>
        <Bone className="aspect-video !rounded-none lg:!rounded-md" />
        <div className="flex flex-col gap-3 px-3 pt-3 lg:px-0">
          <Bone className="h-6 w-2/3" />
          <Bone className="h-3 w-1/3" />
          <div className="flex gap-gutter-sm">
            <Bone className="h-9 w-20 !rounded-full" />
            <Bone className="h-9 w-22 !rounded-full" />
            <Bone className="h-9 w-30 !rounded-full" />
          </div>
        </div>
      </div>
      <div className="mt-gutter-md lg:mt-0">
        <Bone className="mx-3 mb-gutter-sm h-6 w-24 lg:mx-gutter-sm" />
        {times(5, (i) => (
          <div key={i} className="flex gap-3 px-3 py-gutter-sm md:px-gutter-sm md:py-1.5">
            <Bone className="aspect-video w-40 shrink-0" />
            <Lines />
          </div>
        ))}
      </div>
    </Frame>
  );
}

/** You: photo and name, then rows. */
export function ProfileSkeleton() {
  return (
    <Frame page="profile" className="max-w-[860px] md:pl-gutter-sm md:pr-gutter-lg">
      <div className="flex items-center gap-gutter-md px-gutter-md pb-gutter-md pt-3 md:gap-gutter-lg md:px-gutter-sm md:pb-7">
        <Bone className="h-18 w-18 shrink-0 !rounded-full md:h-28 md:w-28" />
        <Lines />
      </div>
      {times(6, (i) => (
        <Row key={i} />
      ))}
    </Frame>
  );
}

function Row() {
  return (
    <div className="flex items-center gap-5 px-gutter-md py-[13px] md:px-gutter-sm">
      <Bone className="h-6 w-6 shrink-0 !rounded-full" />
      <Bone className="h-4 w-40" />
    </div>
  );
}

/** A page opened from You: its title is known already, the rest is a form or rows. */
export function SettingSkeleton({ page, title, rows = false }: { page: string; title: string; rows?: boolean }) {
  return (
    <SettingPage title={title} rows={rows}>
      <Frame page={page} className={rows ? "" : "flex flex-col gap-[18px]"}>
        {rows
          ? times(3, (i) => <Row key={i} />)
          : times(3, (i) => (
              <div key={i} className="flex flex-col gap-1.5">
                <Bone className="h-4 w-28" />
                <Bone className="h-12" />
              </div>
            ))}
      </Frame>
    </SettingPage>
  );
}

/** Checkout: the fee, the account and the button. */
export function CheckoutSkeleton() {
  return (
    <main className="mx-auto w-full max-w-[520px]">
      <BackHeader title="Checkout" href="/" />
      <Frame page="checkout" className="flex flex-col gap-gutter-lg px-gutter-md pt-gutter-sm">
        <Bone className="h-10 w-3/4" />
        <Bone className="h-6" />
        <Bone className="h-28" />
        <Bone className="h-[42px] !rounded-full" />
      </Frame>
    </main>
  );
}

/** A certificate and its two buttons. */
export function CertificateSkeleton() {
  return (
    <main className="mx-auto w-full max-w-[860px]">
      <BackHeader title="Certificate" href="/profile" />
      <Frame page="certificate" className="flex flex-col gap-gutter-md px-3 pt-gutter-sm md:px-gutter-md">
        <Bone className="h-[440px] !rounded-md" />
        <Bone className="h-[42px] !rounded-full" />
        <Bone className="h-[42px] !rounded-full" />
      </Frame>
    </main>
  );
}

/** One column of boxes: an admin's view of a learner, the admin's profile. */
export function PanelsSkeleton({ page, className }: { page: string; className: string }) {
  return (
    <Frame page={page} className={`flex w-full flex-col gap-gutter-lg px-gutter-md py-gutter-lg md:px-gutter-lg ${className}`}>
      <Bone className="h-8 w-48" />
      <Bone className="h-48 !rounded-md" />
      <Bone className="h-24 !rounded-md" />
      <Bone className="h-24 !rounded-md" />
    </Frame>
  );
}

/** Admin Overview: four numbers, then two lists. */
export function StatsSkeleton() {
  return (
    <Frame page="admin-overview" className={adminPage}>
      <Bone className="h-12 w-64" />
      <div className="grid grid-cols-2 gap-gutter-md lg:grid-cols-4">
        {times(4, (i) => <Bone key={i} className="h-28 !rounded-md" />)}
      </div>
      <div className="grid grid-cols-1 gap-gutter-lg lg:grid-cols-12">
        <Bone className="h-80 !rounded-md lg:col-span-7" />
        <Bone className="h-80 !rounded-md lg:col-span-5" />
      </div>
    </Frame>
  );
}

/** Admin lists: a title, a row of filters and a table. */
export function TableSkeleton({ page }: { page: string }) {
  return (
    <Frame page={page} className={adminPage}>
      <Bone className="h-12 w-64" />
      <Bone className="h-9 w-full max-w-md !rounded-full" />
      <div className="flex flex-col divide-y divide-outline-variant rounded-md border border-outline-variant">
        {times(8, (i) => (
          <div key={i} className="flex items-center gap-gutter-md px-gutter-md py-gutter-sm">
            <Bone className="h-10 w-10 shrink-0" />
            <Lines />
          </div>
        ))}
      </div>
    </Frame>
  );
}

/** Admin upload and edit pages: the header line, the form, and the file card (first on phones). */
export function FormSkeleton({ page }: { page: string }) {
  return (
    <Frame page={page} className="flex flex-col pb-gutter-lg">
      <div className="border-b border-outline-variant px-gutter-md py-gutter-sm md:px-gutter-lg">
        <Bone className="h-8 w-48" />
      </div>
      <div className="grid gap-gutter-lg px-gutter-md py-gutter-lg md:px-gutter-lg lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex flex-col gap-gutter-lg">
          {times(5, (i) => (
            <div key={i} className="flex flex-col gap-gutter-sm">
              <Bone className="h-4 w-28" />
              <Bone className="h-10" />
            </div>
          ))}
        </div>
        <Bone className="order-first h-48 !rounded-md lg:order-none" />
      </div>
    </Frame>
  );
}
