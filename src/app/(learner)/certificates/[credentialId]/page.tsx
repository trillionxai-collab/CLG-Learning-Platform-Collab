import { notFound } from "next/navigation";
import { CertificateActions } from "@/components/library/CertificateActions";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { TapLink } from "@/components/ui/TapLink";
import { getViewer } from "@/lib/access";
import { formatDate, formatDuration, lessonCountLabel } from "@/lib/format";
import { getOwnCertificate } from "@/lib/library";

/** Certificate of Completion (Stitch 6b). Only its owner can open it; anyone else gets a 404. */
export default async function CertificatePage({ params }: PageProps<"/certificates/[credentialId]">) {
  const { credentialId } = await params;
  const viewer = await getViewer();
  const certificate = await getOwnCertificate(viewer.userId, credentialId);
  if (!certificate) notFound();

  return (
    <main className="mx-auto flex w-full max-w-[1120px] flex-col gap-gutter-lg px-gutter-md py-gutter-lg md:px-gutter-lg">
      <TapLink
        href="/profile"
        className="inline-flex w-fit items-center gap-gutter-xs font-label text-label-lg text-on-surface-variant hover:text-on-surface"
      >
        <Icon name="arrow_back" className="text-title-md" />
        Profile
      </TapLink>

      <div className="grid grid-cols-1 items-start gap-gutter-lg lg:grid-cols-12 lg:gap-gutter-xl">
        <section
          aria-label="Certificate"
          className="print-area flex flex-col items-center gap-gutter-lg rounded-md border border-primary bg-surface-container-low p-gutter-lg text-center md:p-gutter-xl lg:col-span-8"
        >
          <div className="flex items-center gap-gutter-sm">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary">
              <Icon name="eco" className="text-headline-sm" />
            </span>
            <span className="font-headline text-headline-sm text-on-surface">
              Cannalogic Wellness Academy
            </span>
          </div>

          <div className="flex w-full flex-col gap-gutter-xs border-t border-outline-variant pt-gutter-lg">
            <span className="font-label text-label-lg text-primary">CERTIFICATE OF COMPLETION</span>
            <p className="pt-gutter-sm font-body text-body-md text-on-surface-variant">This certifies that</p>
            <h1 className="font-headline text-display-lg-mobile text-on-surface md:text-display-lg">
              {certificate.name}
            </h1>
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <p className="font-body text-body-md text-on-surface-variant">
              has successfully completed all lessons in
            </p>
            <h2 className="font-headline text-headline-md text-on-surface">{certificate.courseTitle}</h2>
            <p className="font-body text-body-sm tabular-nums text-on-surface-variant">
              {lessonCountLabel(certificate.lessonCount).toLowerCase()} •{" "}
              {formatDuration(certificate.durationSeconds)} guided learning
            </p>
          </div>

          <div className="flex w-full flex-wrap items-center justify-between gap-gutter-md border-t border-outline-variant pt-gutter-lg">
            <div className="text-left">
              <p className="font-body text-body-sm text-on-surface-variant">Issued on</p>
              <p className="font-title text-title-sm tabular-nums text-on-surface">
                {formatDate(certificate.issuedAt)}
              </p>
            </div>
            <div className="text-center">
              <p className="font-body text-body-sm text-on-surface-variant">Credential ID</p>
              <p className="font-mono text-mono-sm tabular-nums text-on-surface">
                {certificate.credentialId}
              </p>
            </div>
            <Badge tone="success">Verified</Badge>
          </div>
        </section>

        <aside className="flex flex-col gap-gutter-md rounded-md border border-outline-variant p-gutter-lg lg:col-span-4">
          <h2 className="font-headline text-headline-sm text-on-surface">Share &amp; Verify</h2>
          <p className="text-pretty font-body text-body-md text-on-surface-variant">
            Your completion credential is permanently verified by Cannalogic Wellness.
          </p>
          <CertificateActions />
          <dl className="flex flex-col gap-gutter-xs border-t border-outline-variant pt-gutter-md">
            <div className="flex items-center justify-between gap-gutter-sm">
              <dt className="font-body text-body-sm text-on-surface-variant">Course</dt>
              <dd className="text-right font-title text-title-sm text-on-surface">{certificate.courseTitle}</dd>
            </div>
            <div className="flex items-center justify-between gap-gutter-sm">
              <dt className="font-body text-body-sm text-on-surface-variant">Status</dt>
              <dd className="font-label text-label-md text-success">100% Completed</dd>
            </div>
          </dl>
        </aside>
      </div>
    </main>
  );
}
