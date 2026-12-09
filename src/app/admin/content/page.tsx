import Link from "next/link";
import { CourseFormButton } from "@/components/admin/CourseForm";
import { PublishToggle } from "@/components/admin/PublishToggle";
import { UploadVideoButton } from "@/components/admin/UploadVideoButton";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { ChipLink } from "@/components/ui/Chip";
import { Icon } from "@/components/ui/Icon";
import { Thumbnail } from "@/components/ui/Thumbnail";
import { requireAdmin } from "@/lib/admin-auth";
import { getContentLibrary, type ResourceRow, type VideoRow } from "@/lib/admin-content";
import { freePreviewLabel, videoLevelsLabel } from "@/lib/content-utils";
import { formatBytes, formatClock, formatDate } from "@/lib/format";

const number = new Intl.NumberFormat("en-IN");

const TABS = ["videos", "courses", "resources"] as const;
type Tab = (typeof TABS)[number];
const FILTERS = [
  { value: "", label: "All" },
  { value: "published", label: "Published" },
  { value: "draft", label: "Unpublished" },
];
const TYPE_LABELS: Record<string, string> = {
  pdf: "PDF Guide",
  poster: "Awareness Poster",
  worksheet: "Worksheet",
  audio: "Audio Guide",
};

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

function href(tab: Tab, q = "", status = ""): string {
  const params = new URLSearchParams({ tab });
  if (q) params.set("q", q);
  if (status) params.set("status", status);
  return `/admin/content?${params}`;
}

const th = "px-gutter-md py-gutter-sm text-left font-label text-label-md uppercase tracking-wide text-on-surface-variant";
const td = "px-gutter-md py-gutter-sm align-middle";

function StatusBadge({ status }: { status: "draft" | "published" }) {
  return status === "published" ? <Badge tone="success">Published</Badge> : <Badge>Unpublished</Badge>;
}

function Table({ label, head, children }: { label: string; head: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-md border border-outline-variant">
      <table aria-label={label} className="w-full min-w-[720px] border-collapse">
        <thead className="bg-surface-container-low">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className={th}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-outline-variant">{children}</tbody>
      </table>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-md border border-outline-variant p-gutter-md font-body text-body-md text-on-surface-variant">
      {children}
    </p>
  );
}

function VideosTab({ videos, q, status }: { videos: VideoRow[]; q: string; status: string }) {
  const needle = q.toLowerCase();
  const visible = videos.filter(
    (v) =>
      (!status || v.status === status) &&
      (!needle ||
        v.title.toLowerCase().includes(needle) ||
        v.topic.toLowerCase().includes(needle) ||
        v.courseTitle.toLowerCase().includes(needle)),
  );

  return (
    <div className="flex flex-col gap-gutter-md">
      <div className="flex flex-wrap items-center gap-gutter-md">
        <form action="/admin/content" className="relative min-w-60 flex-1 md:max-w-md">
          <input type="hidden" name="tab" value="videos" />
          {status && <input type="hidden" name="status" value={status} />}
          <Icon name="search" className="pointer-events-none absolute left-gutter-md top-1/2 -translate-y-1/2 text-title-md text-on-surface-variant" />
          <input
            type="search"
            name="q"
            defaultValue={q}
            aria-label="Filter videos or topics"
            placeholder="Filter videos or topics"
            className="w-full rounded-full bg-surface-container py-gutter-sm pl-10 pr-gutter-md font-body text-body-md text-on-surface outline-none focus:ring-2 focus:ring-primary"
          />
        </form>
        <div className="flex gap-gutter-sm">
          {FILTERS.map((f) => (
            <ChipLink key={f.label} href={href("videos", q, f.value)} active={status === f.value}>
              {f.label}
            </ChipLink>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <Empty>{videos.length === 0 ? "No videos yet. Create a course, then upload the first video." : "No videos match."}</Empty>
      ) : (
        <Table label="Videos" head={["Video", "Topic / Course", "Status", "Views", "Updated", "Publish", ""]}>
          {visible.map((v) => (
            <tr key={v.id}>
              <td className={td}>
                <div className="flex items-center gap-gutter-sm">
                  <span className="shrink-0 rounded-sm bg-on-surface px-1.5 py-0.5 font-mono text-mono-sm tabular-nums text-surface">
                    {v.durationSeconds > 0 ? formatClock(v.durationSeconds) : "--:--"}
                  </span>
                  <div className="min-w-0">
                    <p className="font-title text-title-sm text-on-surface">{v.title}</p>
                    <p className="font-body text-body-sm text-on-surface-variant">{v.attachments}</p>
                  </div>
                </div>
              </td>
              <td className={td}>
                <p className="font-body text-body-md text-on-surface">{v.courseTitle}</p>
                <p className="font-body text-body-sm text-on-surface-variant">{v.topic}</p>
              </td>
              <td className={td}>
                <StatusBadge status={v.status} />
              </td>
              <td className={`${td} font-body text-body-md tabular-nums`}>{number.format(v.views)}</td>
              <td className={`${td} font-body text-body-md tabular-nums`}>{formatDate(v.updatedAt)}</td>
              <td className={td}>
                <PublishToggle kind="lesson" id={v.id} title={v.title} status={v.status} />
              </td>
              <td className={td}>
                <Link
                  href={`/admin/content/courses/${v.courseId}?edit=${v.id}`}
                  aria-label={`Edit ${v.title}`}
                  className="inline-flex rounded-full p-gutter-xs text-on-surface-variant hover:bg-surface-container"
                >
                  <Icon name="edit" className="text-title-md" />
                </Link>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

function CoursesTab({ courses }: { courses: Awaited<ReturnType<typeof getContentLibrary>>["courses"] }) {
  if (courses.length === 0) return <Empty>No courses yet. Use New Course to create the first one.</Empty>;
  return (
    <Table label="Courses" head={["Course", "Access", "Optional Free Preview Video", "Status", "Publish", ""]}>
      {courses.map((c) => (
        <tr key={c.id}>
          <td className={td}>
            <div className="flex items-center gap-gutter-sm">
              <Thumbnail path={c.thumbnailPath} alt="" className="w-20 shrink-0 rounded-sm" />
              <div className="min-w-0">
                <p className="font-title text-title-sm text-on-surface">{c.title}</p>
                <p className="font-body text-body-sm tabular-nums text-on-surface-variant">
                  {videoLevelsLabel(c.lessonCount)} • {number.format(c.enrolled)} enrolled
                </p>
              </div>
            </div>
          </td>
          <td className={`${td} font-body text-body-md text-on-surface`}>Platform Pass</td>
          <td className={`${td} font-body text-body-md tabular-nums text-on-surface`}>{freePreviewLabel(c.freePreview)}</td>
          <td className={td}>
            <StatusBadge status={c.status} />
          </td>
          <td className={td}>
            <PublishToggle kind="course" id={c.id} title={c.title} status={c.status} />
          </td>
          <td className={td}>
            <Link href={`/admin/content/courses/${c.id}`} className="font-label text-label-lg text-primary hover:underline">
              Manage Videos
            </Link>
          </td>
        </tr>
      ))}
    </Table>
  );
}

function ResourcesTab({ resources }: { resources: ResourceRow[] }) {
  if (resources.length === 0) return <Empty>No resources yet. Use Add Resource to upload a PDF, poster, worksheet or audio guide.</Empty>;
  return (
    <Table label="Resources" head={["Resource", "Type", "Status", "Publish", ""]}>
      {resources.map((r) => (
        <tr key={r.id}>
          <td className={td}>
            <p className="font-title text-title-sm text-on-surface">{r.title}</p>
            <p className="font-body text-body-sm tabular-nums text-on-surface-variant">
              {r.fileName} • {formatBytes(r.sizeBytes)}
              {r.courseTitle && ` • ${r.courseTitle}`}
            </p>
          </td>
          <td className={`${td} font-body text-body-md text-on-surface`}>{TYPE_LABELS[r.type] ?? r.type}</td>
          <td className={td}>
            <StatusBadge status={r.status} />
          </td>
          <td className={td}>
            <PublishToggle kind="resource" id={r.id} title={r.title} status={r.status} />
          </td>
          <td className={td}>
            <Link
              href={`/admin/content/resources/${r.id}`}
              aria-label={`Edit ${r.title}`}
              className="inline-flex rounded-full p-gutter-xs text-on-surface-variant hover:bg-surface-container"
            >
              <Icon name="edit" className="text-title-md" />
            </Link>
          </td>
        </tr>
      ))}
    </Table>
  );
}

export default async function ContentLibraryPage({ searchParams }: PageProps<"/admin/content">) {
  await requireAdmin();
  const params = await searchParams;
  const tab: Tab = TABS.find((t) => t === first(params.tab)) ?? "videos";
  const q = first(params.q);
  const statusParam = first(params.status);
  const status = statusParam === "published" || statusParam === "draft" ? statusParam : "";

  const { videos, courses, resources } = await getContentLibrary();
  const tabs: { id: Tab; label: string }[] = [
    { id: "videos", label: `Videos (${videos.length})` },
    { id: "courses", label: `Courses (${courses.length})` },
    { id: "resources", label: `Resources & PDFs (${resources.length})` },
  ];

  return (
    <main className="flex flex-col gap-gutter-lg px-gutter-md py-gutter-lg md:px-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-on-surface">Content Library</h1>
          <p className="font-body text-body-md text-on-surface-variant">
            YouTube-style video studio, topics, and downloadable resources
          </p>
        </div>
        <div className="flex flex-wrap gap-gutter-sm">
          <CourseFormButton />
          <ButtonLink href="/admin/content/resources/new" variant="secondary" className="gap-gutter-xs">
            <Icon name="note_add" className="text-title-md" />
            Add Resource
          </ButtonLink>
          <UploadVideoButton courses={courses.map((c) => ({ id: c.id, title: c.title }))} />
        </div>
      </div>

      <nav aria-label="Content sections" className="flex gap-gutter-lg overflow-x-auto border-b border-outline-variant">
        {tabs.map((t) => (
          <Link
            key={t.id}
            href={href(t.id)}
            aria-current={tab === t.id ? "page" : undefined}
            className={`-mb-px shrink-0 border-b-2 px-gutter-xs py-gutter-sm font-label text-label-lg tabular-nums ${
              tab === t.id
                ? "border-primary text-on-surface"
                : "border-transparent text-on-surface-variant hover:text-on-surface"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "videos" && <VideosTab videos={videos} q={q} status={status} />}
      {tab === "courses" && <CoursesTab courses={courses} />}
      {tab === "resources" && <ResourcesTab resources={resources} />}
    </main>
  );
}
