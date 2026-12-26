import Image from "next/image";
import { signOut } from "@/app/(auth)/actions";
import { ChangePassword } from "@/components/profile/ChangePassword";
import { EditProfile } from "@/components/profile/EditProfile";
import { PurchaseHistory } from "@/components/profile/PurchaseHistory";
import { VerifyEmail } from "@/components/profile/VerifyEmail";
import { Icon } from "@/components/ui/Icon";
import { TapLink } from "@/components/ui/TapLink";
import { getViewer } from "@/lib/access";
import { formatLearned, formatMonthYear } from "@/lib/format";
import { formatIndianMobile } from "@/lib/phone";
import { getMyCourses, getProfileData } from "@/lib/library";
import { getPaymentSettings } from "@/lib/payments";

export default async function ProfilePage() {
  const viewer = await getViewer();
  const [profile, courses, payments] = await Promise.all([
    getProfileData(viewer.userId),
    getMyCourses(viewer.userId),
    getPaymentSettings(),
  ]);
  const initial = (viewer.fullName || viewer.email).trim().charAt(0).toUpperCase() || "?";

  const stats = [
    { value: String(courses.length), label: "Courses" },
    { value: formatLearned(profile.secondsWatched), label: "Learned" },
    { value: String(profile.certificates.length), label: "Certificates" },
  ];

  return (
    <main className="mx-auto grid w-full max-w-[1040px] grid-cols-1 items-start gap-gutter-lg px-gutter-md py-gutter-md pb-gutter-xl md:px-gutter-lg lg:grid-cols-12 lg:gap-gutter-xl">
      <section className="flex flex-col gap-gutter-lg rounded-md border border-outline-variant p-gutter-lg lg:col-span-5">
        <div className="flex items-center gap-gutter-md">
          <span className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary text-on-primary">
            {viewer.avatarUrl ? (
              <Image src={viewer.avatarUrl} alt={viewer.fullName || "Profile photo"} fill unoptimized className="object-cover" />
            ) : (
              <span className="font-headline text-headline-md">{initial}</span>
            )}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-headline text-headline-md text-on-surface">
              {viewer.fullName || "Your profile"}
            </h1>
          </div>
        </div>

        <dl className="flex flex-col divide-y divide-outline-variant rounded-md border border-outline-variant">
          <div className="flex items-center gap-gutter-sm px-gutter-md py-gutter-sm">
            <Icon name="mail" className="text-title-md text-on-surface-variant" />
            <div className="min-w-0 flex-1">
              <dt className="font-body text-body-sm text-on-surface-variant">Email</dt>
              <dd className="truncate font-body text-body-md text-on-surface">{viewer.email}</dd>
            </div>
            {viewer.emailVerified ? (
              <span className="shrink-0 rounded-full bg-success-container px-gutter-xs py-0.5 font-label text-label-sm text-on-success-container">
                Verified
              </span>
            ) : (
              <VerifyEmail email={viewer.email} />
            )}
          </div>
          <div className="flex items-center gap-gutter-sm px-gutter-md py-gutter-sm">
            <Icon name="smartphone" className="text-title-md text-on-surface-variant" />
            <div className="min-w-0 flex-1">
              <dt className="font-body text-body-sm text-on-surface-variant">Mobile</dt>
              <dd className="truncate font-body text-body-md text-on-surface">
                {viewer.phone ? formatIndianMobile(viewer.phone) : "Not added"}
              </dd>
            </div>
          </div>
        </dl>

        <dl className="grid grid-cols-3 gap-gutter-sm">
          {stats.map((stat) => (
            <div key={stat.label} className="rounded-md bg-surface-container-low p-gutter-sm text-center">
              <dd className="font-headline text-headline-sm tabular-nums text-on-surface">{stat.value}</dd>
              <dt className="font-body text-body-sm text-on-surface-variant">{stat.label}</dt>
            </div>
          ))}
        </dl>

        <div className="flex flex-col gap-gutter-sm">
          <EditProfile
            userId={viewer.userId}
            fullName={viewer.fullName}
            email={viewer.email}
            emailVerified={viewer.emailVerified}
            phone={viewer.phone}
            avatarUrl={viewer.avatarUrl}
          />
          <ChangePassword variant="button" />
          <form action={signOut}>
            <button
              type="submit"
              className="w-full rounded-full border border-outline-variant px-gutter-md py-gutter-xs font-label text-label-lg text-error hover:bg-error-container"
            >
              Sign Out
            </button>
          </form>
        </div>
      </section>

      <section className="flex flex-col gap-gutter-lg lg:col-span-7">
        <div className="flex flex-col gap-gutter-sm">
          <h2 className="font-headline text-headline-sm text-on-surface">Certificates</h2>
          {profile.certificates.length === 0 ? (
            <p className="rounded-md border border-outline-variant p-gutter-md font-body text-body-md text-on-surface-variant">
              Finish every lesson in a course to earn its certificate.
            </p>
          ) : (
            <ul className="flex flex-col gap-gutter-sm">
              {profile.certificates.map((certificate) => (
                <li
                  key={certificate.credentialId}
                  className="flex items-center justify-between gap-gutter-md rounded-md border border-outline-variant p-gutter-md"
                >
                  <div className="flex min-w-0 items-center gap-gutter-sm">
                    <Icon name="workspace_premium" className="text-headline-md text-primary" />
                    <div className="min-w-0">
                      <p className="truncate font-title text-title-md text-on-surface">{certificate.courseTitle}</p>
                      <p className="font-body text-body-sm text-on-surface-variant">
                        Issued {formatMonthYear(certificate.issuedAt)} • Verified
                      </p>
                    </div>
                  </div>
                  <TapLink
                    href={`/certificates/${certificate.credentialId}`}
                    className="shrink-0 rounded-full bg-surface-container px-gutter-md py-gutter-xs font-label text-label-md text-on-surface hover:bg-surface-container-high"
                  >
                    View
                  </TapLink>
                </li>
              ))}
            </ul>
          )}
        </div>

        {(payments.enabled || profile.purchases.length > 0) && (
          <div className="flex flex-col gap-gutter-sm">
            <h2 className="font-headline text-headline-sm text-on-surface">Purchase History</h2>
            <PurchaseHistory purchases={profile.purchases} />
          </div>
        )}
      </section>
    </main>
  );
}
