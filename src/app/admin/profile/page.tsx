import { signOut } from "@/app/(auth)/actions";
import { PaymentCard } from "@/components/admin/PaymentCard";
import { ChangePassword } from "@/components/profile/ChangePassword";
import { EditProfile } from "@/components/profile/EditProfile";
import { VerifyEmail } from "@/components/profile/VerifyEmail";
import { Icon } from "@/components/ui/Icon";
import { requireAdmin } from "@/lib/admin-auth";
import { getViewer } from "@/lib/access";
import { getPaymentSettings, razorpayKeys } from "@/lib/payments";
import { formatIndianMobile } from "@/lib/phone";

export default async function AdminProfilePage() {
  await requireAdmin();
  const [viewer, payments] = await Promise.all([getViewer(), getPaymentSettings()]);
  const initial = (viewer.fullName || viewer.email).trim().charAt(0).toUpperCase() || "?";

  return (
    <main className="flex max-w-4xl flex-col gap-gutter-lg px-gutter-md py-gutter-lg md:px-gutter-lg">
      <div>
        <h1 className="font-headline text-headline-lg text-on-surface">Admin Profile</h1>
        <p className="font-body text-body-md text-on-surface-variant">
          Manage your administrator account and security
        </p>
      </div>

      <section className="flex flex-wrap items-center justify-between gap-gutter-md rounded-md border border-outline-variant p-gutter-lg">
        <div className="flex min-w-0 items-center gap-gutter-md">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-secondary text-on-secondary">
            <span className="font-headline text-headline-md">{initial}</span>
          </span>
          <div className="min-w-0">
            <p className="truncate font-headline text-headline-sm text-on-surface">{viewer.fullName || "Administrator"}</p>
            <p className="truncate font-body text-body-md text-on-surface-variant">{viewer.email}</p>
            <p className="truncate font-body text-body-md tabular-nums text-on-surface-variant">
              {viewer.phone ? formatIndianMobile(viewer.phone) : "No mobile added"}
            </p>
            {!viewer.emailVerified && (
              <div className="flex flex-wrap items-center gap-gutter-xs">
                <VerifyEmail email={viewer.email} />
              </div>
            )}
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-secondary px-gutter-md py-gutter-xs font-label text-label-md text-on-secondary">
          Super Admin
        </span>
      </section>

      <section className="divide-y divide-outline-variant overflow-hidden rounded-md border border-outline-variant">
        <EditProfile
          contactOnly
          userId={viewer.userId}
          fullName={viewer.fullName}
          email={viewer.email}
          emailVerified={viewer.emailVerified}
          phone={viewer.phone}
          avatarUrl={viewer.avatarUrl}
        />
        <ChangePassword variant="row" />
      </section>

      <PaymentCard enabled={payments.enabled} feeRupees={payments.feePaise / 100} keys={razorpayKeys()} />

      <form action={signOut}>
        <button
          type="submit"
          className="inline-flex items-center gap-gutter-xs rounded-full border border-outline-variant px-gutter-lg py-gutter-sm font-label text-label-lg text-error hover:bg-error-container"
        >
          <Icon name="logout" className="text-title-md" />
          Sign Out
        </button>
      </form>
    </main>
  );
}
