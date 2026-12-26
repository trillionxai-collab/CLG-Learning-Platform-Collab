import Image from "next/image";
import { signOut } from "@/app/(auth)/actions";
import { AccountLink, AccountRowContent, accountRowClass } from "@/components/profile/AccountRow";
import { VerifyEmail } from "@/components/profile/VerifyEmail";
import { PictureBadge } from "@/components/course/MediaRow";
import { ProgressLine } from "@/components/ui/ProgressLine";
import { TapLink } from "@/components/ui/TapLink";
import { Thumbnail } from "@/components/ui/Thumbnail";
import { getViewer } from "@/lib/access";
import { formatClock, formatMonthYear, formatWatchTime } from "@/lib/format";
import { getCertificates, getMyCourses, getPurchases, getSecondsWatched, type MyCourse } from "@/lib/library";
import { getPaymentSettings } from "@/lib/payments";

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** You: photo, name and totals, then one row for each thing a learner can open or change. */
export default async function YouPage() {
  const viewer = await getViewer();
  const [courses, seconds, certificates, purchases, payments] = await Promise.all([
    getMyCourses(viewer),
    getSecondsWatched(viewer.userId),
    getCertificates(viewer.userId),
    getPurchases(viewer.userId),
    getPaymentSettings(),
  ]);
  const watching = courses.filter((course) => course.next.percent < 100);
  const initial = (viewer.fullName || viewer.email).trim().charAt(0).toUpperCase() || "?";

  return (
    <main className="max-w-[860px] pb-gutter-xl md:pl-gutter-sm md:pr-gutter-lg">
      <div className="flex items-center gap-gutter-md px-gutter-md pb-gutter-md pt-3 md:gap-gutter-lg md:px-gutter-sm md:pb-7">
        <span className="relative flex h-18 w-18 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary text-[30px] text-on-primary md:h-28 md:w-28 md:text-[48px]">
          {viewer.avatarUrl ? (
            <Image src={viewer.avatarUrl} alt="" fill unoptimized className="object-cover" />
          ) : (
            initial
          )}
        </span>
        <div className="min-w-0">
          <h1 className="line-clamp-2 text-[22px] font-bold leading-7 text-on-surface wrap-anywhere md:text-[32px] md:leading-10">
            {viewer.fullName || "Your profile"}
          </h1>
          <p className="text-body-sm tabular-nums text-on-surface-variant md:text-body-md">
            {count(courses.length, "course")} · {formatWatchTime(seconds)} learned ·{" "}
            {count(certificates.length, "certificate")}
          </p>
        </div>
      </div>

      {!viewer.emailVerified && (
        <div className="px-3 pb-gutter-sm md:px-gutter-sm">
          <VerifyEmail email={viewer.email} />
        </div>
      )}

      {watching.length > 0 && <ContinueWatching courses={watching} />}

      <SectionTitle>Certificates</SectionTitle>
      {certificates.length === 0 ? (
        <p className="px-gutter-md pb-gutter-sm font-body text-body-md text-on-surface-variant md:px-gutter-sm">
          Finish every lesson in a course to earn its certificate.
        </p>
      ) : (
        <ul>
          {certificates.map((certificate) => (
            <li key={certificate.credentialId}>
              <AccountLink
                href={`/certificates/${certificate.credentialId}`}
                icon="workspace_premium"
                label={certificate.courseTitle}
                detail={`Issued ${formatMonthYear(certificate.issuedAt)}`}
              />
            </li>
          ))}
        </ul>
      )}

      <div className="my-gutter-sm border-t border-outline-variant md:mx-gutter-sm md:my-3" />

      <nav aria-label="Your account">
        <AccountLink href="/profile/edit" icon="person" label="Edit profile" />
        <AccountLink href="/profile/contact" icon="mail" label="Email and mobile" />
        <AccountLink href="/profile/password" icon="lock" label="Change password" />
        {(payments.enabled || purchases.length > 0) && (
          <AccountLink href="/profile/purchases" icon="receipt_long" label="Purchase history" />
        )}
      </nav>
      <form action={signOut}>
        <button type="submit" className={accountRowClass}>
          <AccountRowContent icon="logout" label="Sign out" end={null} />
        </button>
      </form>
    </main>
  );
}

function SectionTitle({ id, children }: { id?: string; children: string }) {
  return (
    <h2 id={id} className="px-3 pb-gutter-sm pt-gutter-md text-[18px] font-bold leading-6 text-on-surface md:px-gutter-sm">
      {children}
    </h2>
  );
}

/** Phones only: computers have My Courses in the menu beside this. */
function ContinueWatching({ courses }: { courses: MyCourse[] }) {
  return (
    <section aria-labelledby="continue-title" className="md:hidden">
      <SectionTitle id="continue-title">Continue watching</SectionTitle>
      <div className="flex gap-gutter-sm overflow-x-auto px-3 pb-gutter-sm [scrollbar-width:none]">
        {courses.map(({ courseId, slug, title, next }) => (
          <TapLink key={courseId} href={`/courses/${slug}/lessons/${next.id}`} className="w-[150px] shrink-0">
            <Thumbnail path={next.thumbnailPath} alt="" className="mb-1.5 rounded">
              {next.durationSeconds > 0 && <PictureBadge small>{formatClock(next.durationSeconds)}</PictureBadge>}
              {next.percent > 0 && <ProgressLine percent={next.percent} />}
            </Thumbnail>
            <span className="line-clamp-2 text-[14px] font-medium leading-[18px] text-on-surface">{next.title}</span>
            <span className="line-clamp-1 text-body-sm text-on-surface-variant">{title}</span>
          </TapLink>
        ))}
      </div>
    </section>
  );
}
