import { redirect } from "next/navigation";
import { AccessBadge } from "@/components/admin/AccessBadge";
import { ChipLink } from "@/components/ui/Chip";
import { Icon } from "@/components/ui/Icon";
import { TapLink } from "@/components/ui/TapLink";
import { requireAdmin } from "@/lib/admin-auth";
import { displayName, listUsers, USERS_PER_PAGE, type AccessFilter, type UserRow } from "@/lib/admin-users";
import { timeAgo } from "@/lib/format";
import { getPaymentSettings } from "@/lib/payments";
import { formatIndianMobile } from "@/lib/phone";

const number = new Intl.NumberFormat("en-IN");

const TABS: Array<{ value: AccessFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "paid", label: "Paid" },
  { value: "free", label: "Free" },
];

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

function href(q: string, access: AccessFilter, page = 1): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (access !== "all") params.set("access", access);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/admin/users?${query}` : "/admin/users";
}

const th = "px-gutter-md py-gutter-sm text-left font-label text-label-md uppercase tracking-wide text-on-surface-variant";
const td = "px-gutter-md py-gutter-sm align-middle";

function Row({ user, showAccess }: { user: UserRow; showAccess: boolean }) {
  const name = displayName(user);
  return (
    <tr>
      <td className={td}>
        <TapLink href={`/admin/users/${user.id}`} className="flex items-center gap-gutter-sm">
          <span
            aria-hidden
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-container font-label text-label-lg text-on-primary-container"
          >
            {name.charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0">
            <span className="block truncate font-title text-title-sm text-on-surface">{name}</span>
            <span className="block truncate font-body text-body-sm text-on-surface-variant">{user.email}</span>
            {user.phone && (
              <span className="block font-body text-body-sm tabular-nums text-on-surface-variant">
                {formatIndianMobile(user.phone)}
              </span>
            )}
          </span>
        </TapLink>
      </td>
      <td className={`${td} font-body text-body-md text-on-surface`}>
        {user.latestCourseTitle ?? <span className="text-on-surface-variant">Not started</span>}
      </td>
      <td className={td}>
        {user.latestCoursePercent === null ? (
          <span className="font-body text-body-md text-on-surface-variant">None</span>
        ) : (
          <div className="flex items-center gap-gutter-sm">
            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-surface-container-high">
              <div className="h-full rounded-full bg-primary" style={{ width: `${user.latestCoursePercent}%` }} />
            </div>
            <span className="font-label text-label-md tabular-nums text-on-surface">{user.latestCoursePercent}%</span>
          </div>
        )}
      </td>
      {showAccess && (
        <td className={td}>
          <div className="flex flex-wrap items-center gap-gutter-xs">
            <AccessBadge paid={user.hasAccess} earlyAccess={user.earlyAccess} />
            {user.paidTwice && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-error-container px-gutter-sm py-0.5 font-label text-label-md text-on-error-container">
                <Icon name="warning" className="text-label-md" />
                Paid twice
              </span>
            )}
          </div>
        </td>
      )}
      <td className={`${td} font-body text-body-md tabular-nums text-on-surface-variant`}>
        {user.lastSignInAt ? timeAgo(user.lastSignInAt) : "Never"}
      </td>
    </tr>
  );
}

export default async function AdminUsersPage({ searchParams }: PageProps<"/admin/users">) {
  await requireAdmin();
  const [params, { enabled: paymentsOn }] = await Promise.all([searchParams, getPaymentSettings()]);
  const q = first(params.q);
  const accessParam = first(params.access);
  // With payments off nobody is "paid" or "free", so an old link's filter is ignored.
  const access: AccessFilter = paymentsOn && (accessParam === "paid" || accessParam === "free") ? accessParam : "all";
  const requested = Number(first(params.page));
  const page = Number.isInteger(requested) && requested >= 1 ? requested : 1;

  const { rows, total } = await listUsers({ q, access, page });
  const lastPage = Math.max(1, Math.ceil(total / USERS_PER_PAGE));
  if (page > lastPage) redirect(href(q, access, lastPage));

  const from = (page - 1) * USERS_PER_PAGE + 1;
  const to = from + rows.length - 1;

  return (
    <main className="flex flex-col gap-gutter-lg px-gutter-md py-gutter-lg md:px-gutter-lg">
      <div>
        <h1 className="font-headline text-headline-lg text-on-surface">Users</h1>
        <p className="font-body text-body-md text-on-surface-variant">View and manage learner accounts</p>
      </div>

      <div className="flex flex-wrap items-center gap-gutter-md">
        {paymentsOn && (
          <nav aria-label="Access filter" className="flex gap-gutter-sm">
            {TABS.map((tab) => (
              <ChipLink key={tab.value} href={href(q, tab.value)} active={access === tab.value}>
                {tab.label}
              </ChipLink>
            ))}
          </nav>
        )}
        <form action="/admin/users" className="relative min-w-60 flex-1 md:max-w-md">
          {access !== "all" && <input type="hidden" name="access" value={access} />}
          <Icon
            name="search"
            className="pointer-events-none absolute left-gutter-md top-1/2 -translate-y-1/2 text-title-md text-on-surface-variant"
          />
          <input
            type="search"
            name="q"
            defaultValue={q}
            maxLength={100}
            aria-label="Search learner, email or mobile"
            placeholder="Search learner, email or mobile"
            className="w-full rounded-full bg-surface-container py-gutter-sm pl-10 pr-gutter-md font-body text-body-md text-on-surface outline-none focus:ring-2 focus:ring-primary"
          />
        </form>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-md border border-outline-variant p-gutter-md font-body text-body-md text-on-surface-variant">
          {q || access !== "all" ? "No users match." : "No users yet."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-outline-variant">
          <table aria-label="Users" className="w-full min-w-[720px] border-collapse">
            <thead className="bg-surface-container-low">
              <tr>
                {["Learner", "Latest Course", "Progress", ...(paymentsOn ? ["Access"] : []), "Last Login"].map((h) => (
                  <th key={h} scope="col" className={th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {rows.map((user) => (
                <Row key={user.id} user={user} showAccess={paymentsOn} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <p aria-live="polite" className="font-body text-body-sm tabular-nums text-on-surface-variant">
          {total === 0 ? "0 users" : `Showing ${number.format(from)}-${number.format(to)} of ${number.format(total)} users`}
        </p>
        {lastPage > 1 && (
          <nav aria-label="Pages" className="flex items-center gap-gutter-sm">
            {page > 1 ? (
              <TapLink
                href={href(q, access, page - 1)}
                rel="prev"
                className="rounded-full border border-outline-variant px-gutter-md py-gutter-xs font-label text-label-lg text-on-surface hover:bg-surface-container"
              >
                Previous
              </TapLink>
            ) : null}
            <span className="font-label text-label-md tabular-nums text-on-surface-variant">
              Page {page} of {lastPage}
            </span>
            {page < lastPage ? (
              <TapLink
                href={href(q, access, page + 1)}
                rel="next"
                className="rounded-full border border-outline-variant px-gutter-md py-gutter-xs font-label text-label-lg text-on-surface hover:bg-surface-container"
              >
                Next
              </TapLink>
            ) : null}
          </nav>
        )}
      </div>
    </main>
  );
}
