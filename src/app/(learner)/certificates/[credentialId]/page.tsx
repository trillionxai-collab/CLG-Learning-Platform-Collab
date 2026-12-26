import Image from "next/image";
import { notFound } from "next/navigation";
import { CertificateActions } from "@/components/library/CertificateActions";
import { BackHeader } from "@/components/ui/BackHeader";
import { Badge } from "@/components/ui/Badge";
import { getViewer } from "@/lib/access";
import { formatDate, formatDuration, lessonsLabel } from "@/lib/format";
import { getOwnCertificate } from "@/lib/library";

/**
 * Certificate of Completion. Only its owner can open it; anyone else gets a
 * 404. The PDF says the same: change `drawCertificate` along with this.
 */
export default async function CertificatePage({ params }: PageProps<"/certificates/[credentialId]">) {
  const { credentialId } = await params;
  const viewer = await getViewer();
  const certificate = await getOwnCertificate(viewer.userId, credentialId);
  if (!certificate) notFound();

  return (
    <main className="mx-auto w-full max-w-[860px] pb-gutter-xl">
      <BackHeader title="Certificate" href="/profile" />
      <div className="flex flex-col gap-gutter-md px-3 pt-gutter-sm md:px-gutter-md">
        <section
          aria-label="Certificate"
          className="print-area flex flex-col items-center rounded-md border border-primary bg-surface-container-low px-gutter-md py-gutter-lg text-center wrap-anywhere md:p-gutter-xl"
        >
          <Image
            src="/logo-horizontal.svg"
            alt="Cannalogic"
            width={230}
            height={52}
            loading="eager"
            className="h-[52px] w-auto"
          />
          <p className="pt-gutter-sm text-title-sm text-on-surface">Cannalogic Wellness Academy</p>

          <p className="pt-gutter-lg text-[13px] font-medium leading-[18px] text-primary md:pt-gutter-xl">
            CERTIFICATE OF COMPLETION
          </p>
          <p className="pt-3.5 text-body-md text-on-surface-variant">This certifies that</p>
          <h2 className="pt-gutter-xs text-[24px] font-bold leading-8 text-on-surface md:text-[32px] md:leading-10">
            {certificate.name}
          </h2>
          <p className="pt-3.5 text-body-md text-on-surface-variant">has successfully completed all lessons in</p>
          <h3 className="pt-gutter-xs text-headline-md text-on-surface md:text-headline-lg">
            {certificate.courseTitle}
          </h3>
          <p className="pt-gutter-xs text-body-sm tabular-nums text-on-surface-variant">
            {lessonsLabel(certificate.lessonCount)} • {formatDuration(certificate.durationSeconds)} guided learning
          </p>

          <div className="mt-[22px] flex w-full flex-wrap items-center justify-between gap-3 border-t border-outline-variant pt-3.5 text-[13px] leading-5 md:mt-gutter-xl">
            <div className="text-left">
              <p className="text-body-sm text-on-surface-variant">Issued on</p>
              <p className="tabular-nums text-on-surface">{formatDate(certificate.issuedAt)}</p>
            </div>
            <div>
              <p className="text-body-sm text-on-surface-variant">Credential ID</p>
              <p className="tabular-nums text-on-surface">{certificate.credentialId}</p>
            </div>
            <Badge tone="success">Verified</Badge>
          </div>
        </section>

        <CertificateActions certificate={certificate} />
      </div>
    </main>
  );
}
