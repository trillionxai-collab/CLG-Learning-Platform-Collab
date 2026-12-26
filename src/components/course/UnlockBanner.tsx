import { ButtonLink } from "@/components/ui/Button";
import { formatInr } from "@/lib/money";
import { getPaymentSettings } from "@/lib/payments";

/** "All-Access Platform Pass" banner. Hidden once the learner has access. */
export async function UnlockBanner({ hasAccess }: { hasAccess: boolean }) {
  if (hasAccess) return null;
  const { feePaise } = await getPaymentSettings();

  return (
    <section
      aria-labelledby="unlock-banner-title"
      className="flex flex-col gap-gutter-sm rounded-md bg-primary-container p-gutter-md sm:flex-row sm:items-center sm:justify-between sm:gap-gutter-md"
    >
      <div className="min-w-0">
        <h2 id="unlock-banner-title" className="font-title text-title-md text-on-primary-container">
          All-Access Platform Pass
        </h2>
        <p className="font-body text-body-sm text-on-primary-container">
          Your free account lets you browse every course &amp; material. Unlock full access with
          a single platform fee of {formatInr(feePaise)}.
        </p>
      </div>
      <ButtonLink href="/checkout" className="shrink-0">
        Unlock All Materials
      </ButtonLink>
    </section>
  );
}
