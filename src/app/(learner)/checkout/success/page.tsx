import { redirect } from "next/navigation";
import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { getViewer } from "@/lib/access";
import { formatInr } from "@/lib/money";
import { createServerClient } from "@/lib/supabase/server";

/** Confirmation (Stitch 2c): "Platform unlocked!" with the receipt. */
export default async function CheckoutSuccessPage() {
  const viewer = await getViewer();

  const { data: purchase, error } = await (await createServerClient())
    .from("purchases")
    .select("receipt_no, amount_paise, paid_at")
    .eq("user_id", viewer.userId)
    .eq("status", "paid")
    .maybeSingle();
  if (error) throw new Error(`Could not load receipt: ${error.message}`);
  // Nothing paid for this account: this page has nothing to confirm.
  if (!purchase) redirect("/checkout");

  const paidOn = purchase.paid_at
    ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(
        new Date(purchase.paid_at),
      )
    : null;

  return (
    <main className="mx-auto flex w-full max-w-md flex-col items-center gap-gutter-lg px-gutter-md py-gutter-xl text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-success-container text-success">
        <Icon name="check_circle" filled className="text-display-lg" />
      </span>
      <div className="flex flex-col gap-gutter-xs">
        <h1 className="text-[22px] font-bold leading-7 text-on-surface md:text-[28px] md:leading-9">Platform unlocked!</h1>
        <p className="font-body text-body-md text-on-surface-variant">
          Thank you. Every course, video and resource is now open to you.
        </p>
      </div>

      <dl className="grid w-full grid-cols-[auto_1fr] gap-x-gutter-md gap-y-gutter-sm border-y border-outline-variant py-gutter-md text-left font-body text-body-md">
        <dt className="text-on-surface-variant">Receipt no.</dt>
        <dd className="text-right font-mono text-mono-sm text-on-surface">{purchase.receipt_no}</dd>
        <dt className="text-on-surface-variant">Amount paid</dt>
        <dd className="text-right text-on-surface">{formatInr(purchase.amount_paise)}</dd>
        {paidOn && (
          <>
            <dt className="text-on-surface-variant">Date</dt>
            <dd className="text-right text-on-surface">{paidOn}</dd>
          </>
        )}
      </dl>

      <ButtonLink href="/">Start learning</ButtonLink>
    </main>
  );
}
