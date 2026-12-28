import { Avatar } from "@/components/partner/Avatar";
import { CopyLink, ShareLink } from "@/components/partner/Share";
import { SettingRows } from "@/components/partner/SettingRows";
import { AccountLink, AccountRowContent, accountRowClass } from "@/components/profile/AccountRow";
import { TapLink } from "@/components/ui/TapLink";
import { ALL_DAYS, inviteLink, learners, partner, plural, total } from "@/lib/partner-demo";

export default function PartnerProfilePage() {
  return (
    <main className="max-w-[860px] pb-gutter-xl md:pl-gutter-sm md:pr-gutter-lg">
      <div className="flex items-center gap-gutter-md px-gutter-md pb-gutter-md pt-3 md:gap-gutter-lg md:px-gutter-sm">
        <Avatar name={partner.name} photo={partner.photo} className="h-18 w-18 text-[30px] md:h-28 md:w-28" />
        <div className="min-w-0">
          <h1 className="text-[22px] font-bold leading-7 text-on-surface md:text-[32px] md:leading-10">{partner.name}</h1>
          <p className="text-body-sm tabular-nums text-on-surface-variant md:text-body-md">
            Partner · {plural(learners.length, "learner")} · {plural(total("clicks", ALL_DAYS), "click")}
          </p>
        </div>
      </div>

      <section className="mx-3 mb-gutter-sm flex flex-col gap-3 rounded-md bg-surface-container p-gutter-md md:mx-gutter-sm md:flex-row md:items-center">
        <div className="min-w-0 flex-1">
          <h2 className="text-title-sm font-medium text-on-surface">Your invite link</h2>
          <p className="truncate text-body-md text-on-surface-variant">{inviteLink.url}</p>
        </div>
        <div className="flex gap-gutter-sm [&_button]:bg-surface">
          <ShareLink look="primary" title="Learn with me on Cannalogic" url={inviteLink.url} />
          <CopyLink url={inviteLink.url} />
        </div>
      </section>

      <nav aria-label="Your account">
        <AccountLink href="/partner/courses?tab=mine" icon="school" label="My learning" />
        <SettingRows
          settings={[
            { icon: "person", label: "Edit profile", fields: [{ label: "Full name", value: partner.name }] },
            {
              icon: "mail",
              label: "Email and mobile",
              detail: `${partner.email} · ${partner.phone}`,
              fields: [
                { label: "Email", value: partner.email, type: "email" },
                { label: "Mobile", value: partner.phone, type: "tel" },
              ],
            },
            {
              icon: "lock",
              label: "Change password",
              fields: [
                { label: "Old password", type: "password" },
                { label: "New password", type: "password" },
              ],
            },
          ]}
        />
      </nav>
      {/* The demo has no sign-in, so this only goes back to Home. */}
      <TapLink href="/partner" className={accountRowClass}>
        <AccountRowContent icon="logout" label="Sign out" end={null} />
      </TapLink>
    </main>
  );
}
