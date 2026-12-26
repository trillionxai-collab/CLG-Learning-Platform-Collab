import { notFound } from "next/navigation";
import { AccessBadge } from "@/components/admin/AccessBadge";
import { ClearPhoneButton } from "@/components/admin/ClearPhoneButton";
import { LearnerLessons } from "@/components/admin/LearnerLessons";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { TapLink } from "@/components/ui/TapLink";
import { requireAdmin } from "@/lib/admin-auth";
import { displayName, getUserDetail, type UserPurchase } from "@/lib/admin-users";
import { formatDate, formatPaymentMethod, formatWatchTime, timeAgo } from "@/lib/format";
import { formatInr } from "@/lib/money";
import { getPaymentSettings } from "@/lib/payments";
import { formatIndianMobile } from "@/lib/phone";

const card = "rounded-md border border-outline-variant p-gutter-lg";
const h2 = "font-headline text-headline-sm text-on-surface";

/** "Paid ₹199 on Dec 8, 2026 • Receipt CL-2026-000001 • UPI"; parts that are unknown are left out. */
function paymentLine(p: UserPurchase): string {
  return [
    `Paid ${formatInr(p.amountPaise)} on ${formatDate(p.paidAt)}`,
    p.receiptNo && `Receipt ${p.receiptNo}`,
    formatPaymentMethod(p.method),
  ]
    .filter(Boolean)
    .join(" • ");
}

/** "Paid twice on Dec 9, 2026 • payment pay_x • refund manually in Razorpay". */
function duplicateLine(p: UserPurchase): string {
  return [`Paid twice on ${formatDate(p.paidAt)}`, p.paymentId && `payment ${p.paymentId}`, "refund manually in Razorpay"]
    .filter(Boolean)
    .join(" • ");
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-gutter-xs">
      <dt className="font-label text-label-md uppercase tracking-wide text-on-surface-variant">{label}</dt>
      <dd className="break-words font-body text-body-md text-on-surface">{children}</dd>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div role="group" aria-label={label} className="rounded-md bg-surface-container-low p-gutter-md">
      <p className="font-body text-body-sm text-on-surface-variant">{label}</p>
      <p className="mt-gutter-xs font-headline text-headline-lg tabular-nums text-on-surface">{value}</p>
    </div>
  );
}

export default async function AdminUserDetailPage({ params }: PageProps<"/admin/users/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const [user, { enabled: paymentsOn }] = await Promise.all([getUserDetail(id), getPaymentSettings()]);
  if (!user) notFound();

  const name = displayName(user);
  /** Why a learner without a payment has, or does not have, the courses. */
  const unpaid = !paymentsOn
    ? { title: "Full Access", detail: "Payments are off" }
    : user.earlyAccess
      ? { title: "Early Access", detail: "Joined while payments were off" }
      : { title: "Free", detail: "No payment yet" };

  return (
    <main className="flex max-w-4xl flex-col gap-gutter-lg px-gutter-md py-gutter-lg md:px-gutter-lg">
      <div className="flex items-center gap-gutter-sm">
        <TapLink
          href="/admin/users"
          aria-label="Back to users"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-on-surface hover:bg-surface-container"
        >
          <Icon name="arrow_back" className="text-title-md" />
        </TapLink>
        <div className="min-w-0">
          <h1 className="truncate font-headline text-headline-lg text-on-surface">{name}</h1>
          <p className="font-body text-body-md text-on-surface-variant">Learner Account • Profile & Learning Details</p>
        </div>
      </div>

      <section aria-label="Account" className={`${card} flex flex-col gap-gutter-lg`}>
        <div className="flex items-center gap-gutter-md">
          <span
            aria-hidden
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-primary-container font-headline text-headline-md text-on-primary-container"
          >
            {name.charAt(0).toUpperCase()}
          </span>
          <div className="flex min-w-0 flex-col items-start gap-gutter-xs">
            <p className="truncate font-headline text-headline-sm text-on-surface">{name}</p>
            {paymentsOn ? (
              <AccessBadge paid={user.payment !== null} earlyAccess={user.earlyAccess} />
            ) : (
              <Badge tone="success">Full Access</Badge>
            )}
          </div>
        </div>
        <dl className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
          <Fact label="Email">{user.email}</Fact>
          <Fact label="Phone">
            {user.phone ? <span className="tabular-nums">{formatIndianMobile(user.phone)}</span> : "Not set"}
          </Fact>
          <Fact label="Joined">{formatDate(user.joinedAt)}</Fact>
          <Fact label="Last Login">{user.lastSignInAt ? timeAgo(user.lastSignInAt) : "Never"}</Fact>
        </dl>
        {user.phone && <ClearPhoneButton userId={user.id} phoneLabel={formatIndianMobile(user.phone)} />}
      </section>

      <section aria-label="Learning summary" className="grid grid-cols-2 gap-gutter-md lg:grid-cols-4">
        <Stat label="Enrolled Courses" value={String(user.courses.length)} />
        <Stat label="Lessons Completed" value={`${user.lessonsCompleted} / ${user.lessonsTotal}`} />
        <Stat label="Watch Time" value={formatWatchTime(user.secondsWatched)} />
        <Stat label="Certificates" value={String(user.certificates.length)} />
      </section>

      <section aria-label="Course progress" className="flex flex-col gap-gutter-sm">
        <h2 className={h2}>Course progress</h2>
        {user.courses.length === 0 ? (
          <p className="rounded-md border border-outline-variant p-gutter-md font-body text-body-md text-on-surface-variant">
            No lessons started yet.
          </p>
        ) : (
          <ul className="divide-y divide-outline-variant rounded-md border border-outline-variant">
            {user.courses.map((course) => (
              <li key={course.courseId} className="flex flex-col gap-gutter-sm p-gutter-md">
                <div className="flex items-center justify-between gap-gutter-md">
                  <div className="min-w-0">
                    <p className="truncate font-title text-title-sm text-on-surface">{course.title}</p>
                    <p className="font-body text-body-sm tabular-nums text-on-surface-variant">
                      {course.completed} of {course.total} lessons completed • {formatWatchTime(course.secondsWatched)} spent
                    </p>
                  </div>
                  <span className="font-label text-label-lg tabular-nums text-on-surface">{course.percent}%</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-container-high">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${course.percent}%` }} />
                </div>
                <LearnerLessons course={course} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Certificates" className="flex flex-col gap-gutter-sm">
        <h2 className={h2}>Certificates</h2>
        {user.certificates.length === 0 ? (
          <p className="rounded-md border border-outline-variant p-gutter-md font-body text-body-md text-on-surface-variant">
            No certificates yet.
          </p>
        ) : (
          <ul className="divide-y divide-outline-variant rounded-md border border-outline-variant">
            {user.certificates.map((cert) => (
              <li key={cert.credentialId} className="flex items-center gap-gutter-sm p-gutter-md">
                <Icon name="workspace_premium" className="text-headline-md text-primary" />
                <div className="min-w-0">
                  <p className="truncate font-title text-title-sm text-on-surface">{cert.courseTitle}</p>
                  <p className="font-mono text-mono-sm text-on-surface-variant">
                    {cert.credentialId} • {formatDate(cert.issuedAt)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Access" className="flex flex-col gap-gutter-sm">
        <h2 className={h2}>Access</h2>
        <div className="flex flex-col gap-gutter-xs rounded-md border border-outline-variant p-gutter-md">
          {user.payment ? (
            <p className="font-body text-body-md text-on-surface">{paymentLine(user.payment)}</p>
          ) : (
            <>
              <p className="font-title text-title-sm text-on-surface">{unpaid.title}</p>
              <p className="font-body text-body-md text-on-surface-variant">{unpaid.detail}</p>
            </>
          )}
          {user.duplicates.map((dup) => (
            <p
              key={dup.paymentId ?? dup.paidAt}
              className="flex items-start gap-gutter-xs font-body text-body-md text-error"
            >
              <Icon name="warning" className="text-title-md" />
              <span>{duplicateLine(dup)}</span>
            </p>
          ))}
        </div>
      </section>
    </main>
  );
}
