import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { formatInr } from "@/lib/money";
import { getPaymentSettings } from "@/lib/payments";

/** One line that offers every course for the fee. Gone once the learner has access. */
export async function UnlockBanner({ hasAccess }: { hasAccess: boolean }) {
  if (hasAccess) return null;
  const { feePaise } = await getPaymentSettings();

  return (
    <section
      aria-label="Unlock every course"
      className="flex items-center gap-3 bg-primary-container px-3 py-2.5 text-on-primary-container md:rounded-md md:px-gutter-md"
    >
      <Icon name="lock_open" />
      <p className="min-w-0 flex-1 text-[13px] leading-5 tabular-nums md:text-[14px]">
        Unlock every course for {formatInr(feePaise)}
      </p>
      <ButtonLink href="/checkout" className="shrink-0">
        Unlock
      </ButtonLink>
    </section>
  );
}
