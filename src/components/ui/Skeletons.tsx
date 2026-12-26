import type { ReactNode } from "react";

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

const learnerPage = "flex flex-col gap-gutter-lg px-gutter-md py-gutter-md pb-gutter-xl md:px-gutter-lg";
const adminPage = "flex flex-col gap-gutter-lg px-gutter-md py-gutter-lg md:px-gutter-lg";

/** Discover, My Courses and Saved: an optional title, filter chips and a grid of cards. */
export function CardGridSkeleton({ page, title = false }: { page: string; title?: boolean }) {
  return (
    <Frame page={page} className={learnerPage}>
      {title && <Bone className="h-8 w-40" />}
      <div className="flex gap-gutter-sm">{times(3, (i) => <Bone key={i} className="h-7 w-20" />)}</div>
      <div className="grid grid-cols-1 gap-x-gutter-md gap-y-gutter-xl sm:grid-cols-2 xl:grid-cols-3">
        {times(6, (i) => (
          <div key={i} className="flex flex-col gap-gutter-sm">
            <Bone className="aspect-video !rounded-md" />
            <Lines />
          </div>
        ))}
      </div>
    </Frame>
  );
}

/** A course: picture, title and lessons on the left, the access box on the right. */
export function CourseSkeleton() {
  return (
    <Frame
      page="course"
      className="mx-auto grid w-full max-w-[1280px] grid-cols-1 items-start gap-gutter-lg px-gutter-md py-gutter-md md:px-gutter-lg md:py-gutter-lg lg:grid-cols-12 lg:gap-gutter-xl"
    >
      <div className="flex flex-col gap-gutter-lg lg:col-span-8">
        <Bone className="h-5 w-24" />
        <Bone className="aspect-video !rounded-md" />
        <Bone className="h-8 w-2/3" />
        <Bone className="h-4 w-full" />
        {times(4, (i) => <Bone key={i} className="h-14 !rounded-md" />)}
      </div>
      <Bone className="hidden h-72 !rounded-md lg:col-span-4 lg:block" />
    </Frame>
  );
}

/** A lesson: the video, its title, and the list of lessons beside or under it. */
export function WatchSkeleton() {
  return (
    <Frame
      page="lesson"
      className="mx-auto grid w-full max-w-[1440px] grid-cols-1 items-start gap-gutter-lg px-gutter-md py-gutter-md md:px-gutter-lg lg:grid-cols-12"
    >
      <div className="flex flex-col gap-gutter-md lg:col-span-8">
        <Bone className="aspect-video !rounded-md" />
        <Bone className="h-7 w-2/3" />
        <Bone className="h-10 w-1/2" />
      </div>
      <div className="flex flex-col gap-gutter-md lg:col-span-4">
        <Bone className="h-6 w-1/2" />
        {times(5, (i) => (
          <div key={i} className="flex items-center gap-gutter-sm">
            <Bone className="aspect-video w-28 shrink-0" />
            <Lines />
          </div>
        ))}
      </div>
    </Frame>
  );
}

/** The learner's profile: the account box, then certificates and purchases. */
export function ProfileSkeleton() {
  return (
    <Frame
      page="profile"
      className="mx-auto grid w-full max-w-[1040px] grid-cols-1 items-start gap-gutter-lg px-gutter-md py-gutter-md pb-gutter-xl md:px-gutter-lg lg:grid-cols-12 lg:gap-gutter-xl"
    >
      <div className="flex flex-col gap-gutter-lg rounded-md border border-outline-variant p-gutter-lg lg:col-span-5">
        <div className="flex items-center gap-gutter-md">
          <Bone className="h-16 w-16 shrink-0 !rounded-full" />
          <Bone className="h-7 w-1/2" />
        </div>
        <Bone className="h-28 !rounded-md" />
        <Bone className="h-16 !rounded-md" />
        <Bone className="h-9 !rounded-full" />
        <Bone className="h-9 !rounded-full" />
      </div>
      <div className="flex flex-col gap-gutter-lg lg:col-span-7">
        {times(2, (i) => (
          <div key={i} className="flex flex-col gap-gutter-sm">
            <Bone className="h-6 w-36" />
            <Bone className="h-20 !rounded-md" />
          </div>
        ))}
      </div>
    </Frame>
  );
}

/** One column of boxes: checkout, a certificate, an admin's view of a learner, the admin's profile. */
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
