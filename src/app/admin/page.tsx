import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { TapLink } from "@/components/ui/TapLink";
import { Thumbnail } from "@/components/ui/Thumbnail";
import { requireAdmin } from "@/lib/admin-auth";
import { getOverviewStats, getRecentActivity, getTopCourses, type ActivityItem } from "@/lib/admin-stats";
import { lessonCountLabel, timeAgo } from "@/lib/format";
import { getPaymentSettings } from "@/lib/payments";

const number = new Intl.NumberFormat("en-IN");

const ACTIVITY_ICONS: Record<string, { icon: string; tone: string }> = {
  signup: { icon: "person_add", tone: "bg-surface-container text-on-surface-variant" },
  payment: { icon: "payments", tone: "bg-success-container text-on-success-container" },
  duplicate_payment: { icon: "warning", tone: "bg-error-container text-on-error-container" },
  completion: { icon: "task_alt", tone: "bg-primary-container text-on-primary-container" },
  certificate: { icon: "workspace_premium", tone: "bg-primary-container text-on-primary-container" },
};

function plural(count: number, one: string, many: string) {
  return `${number.format(count)} ${count === 1 ? one : many}`;
}

function Kpi({
  label,
  value,
  detail,
  tone = "text-on-surface",
  detailTone = "text-on-surface-variant",
}: {
  label: string;
  value: string;
  detail: string;
  tone?: string;
  detailTone?: string;
}) {
  return (
    <div role="group" aria-label={label} className="rounded-md bg-surface-container-low p-gutter-md">
      <p className="font-body text-body-sm text-on-surface-variant">{label}</p>
      <p data-testid="kpi-value" className={`mt-gutter-xs font-headline text-display-lg-mobile tabular-nums md:text-display-lg ${tone}`}>
        {value}
      </p>
      <p className={`mt-gutter-xs font-label text-label-md tabular-nums ${detailTone}`}>{detail}</p>
    </div>
  );
}

function ActivityRow({ item }: { item: ActivityItem }) {
  const look = ACTIVITY_ICONS[item.kind] ?? ACTIVITY_ICONS.signup;
  return (
    <li className="flex items-center gap-gutter-sm p-gutter-md">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${look.tone}`}>
        <Icon name={look.icon} className="text-title-md" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-title text-title-sm text-on-surface">{`${item.actor_name} ${item.text}`}</p>
        <p className="font-body text-body-sm tabular-nums text-on-surface-variant">{timeAgo(item.at)}</p>
      </div>
    </li>
  );
}

export default async function AdminOverviewPage() {
  await requireAdmin();
  const [stats, topCourses, activity, payments] = await Promise.all([
    getOverviewStats(),
    getTopCourses(5),
    getRecentActivity(10),
    getPaymentSettings(),
  ]);

  return (
    <main className="flex flex-col gap-gutter-lg px-gutter-md py-gutter-lg md:px-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-on-surface">Platform Overview</h1>
          <p className="font-body text-body-md text-on-surface-variant">
            Monitor users, published courses and learner engagement
          </p>
        </div>
        <ButtonLink href="/admin/content" className="gap-gutter-xs">
          <Icon name="video_call" className="text-title-md" />
          Upload Video
        </ButtonLink>
      </div>

      <section aria-label="Key numbers" className={`grid grid-cols-2 gap-gutter-md ${payments.enabled ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
        <Kpi
          label="Total Users"
          value={number.format(stats.totalUsers)}
          detail={`+${number.format(stats.newThisWeek)} this week`}
          detailTone="text-success"
        />
        {payments.enabled && (
          <Kpi
            label="Paid Learners"
            value={number.format(stats.paidUsers)}
            detail={`of ${plural(stats.totalUsers, "user", "users")}`}
            tone="text-primary"
          />
        )}
        <Kpi
          label="Published Courses"
          value={number.format(stats.publishedCourses)}
          detail={`${plural(stats.publishedLessons, "lesson", "lessons")} • ${plural(stats.draftLessons, "draft", "drafts")}`}
        />
        <Kpi
          label="Avg. Completion"
          value={`${stats.avgCompletionPercent}%`}
          detail="Of started courses"
          tone="text-success"
        />
      </section>

      <div className="grid grid-cols-1 items-start gap-gutter-lg lg:grid-cols-12">
        <section aria-label="Top Performing Content" className="flex flex-col gap-gutter-sm lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-headline-sm text-on-surface">Top Performing Content</h2>
            <TapLink href="/admin/content" className="font-label text-label-md text-primary">
              Open Content Library
            </TapLink>
          </div>
          {topCourses.length === 0 ? (
            <p className="rounded-md border border-outline-variant p-gutter-md font-body text-body-md text-on-surface-variant">
              No published courses yet.
            </p>
          ) : (
            <ul className="divide-y divide-outline-variant rounded-md border border-outline-variant">
              {topCourses.map((course) => (
                <li key={course.id} className="flex items-center justify-between gap-gutter-md p-gutter-md">
                  <div className="flex min-w-0 items-center gap-gutter-sm">
                    <Thumbnail path={course.thumbnailPath} alt="" className="w-24 shrink-0 rounded-sm" />
                    <div className="min-w-0">
                      <p className="truncate font-title text-title-sm text-on-surface">{course.title}</p>
                      <p className="font-body text-body-sm tabular-nums text-on-surface-variant">
                        {plural(course.learners, "learner", "learners")} • {course.avgCompletionPercent}% avg completion •{" "}
                        {lessonCountLabel(course.lessonCount).toLowerCase()}
                      </p>
                    </div>
                  </div>
                  <Badge tone="success">Published</Badge>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Recent Platform Activity" className="flex flex-col gap-gutter-sm lg:col-span-5">
          <h2 className="font-headline text-headline-sm text-on-surface">Recent Platform Activity</h2>
          {activity.length === 0 ? (
            <p className="rounded-md border border-outline-variant p-gutter-md font-body text-body-md text-on-surface-variant">
              Nothing has happened yet.
            </p>
          ) : (
            <ul className="divide-y divide-outline-variant rounded-md border border-outline-variant">
              {activity.map((item, index) => (
                <ActivityRow key={`${item.kind}-${item.at}-${index}`} item={item} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
