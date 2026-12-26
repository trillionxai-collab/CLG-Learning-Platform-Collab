import Link from "next/link";
import { redirect } from "next/navigation";
import { PayButton } from "@/components/checkout/PayButton";
import { BackHeader } from "@/components/ui/BackHeader";
import { getViewer } from "@/lib/access";
import { formatInr } from "@/lib/money";
import { getPaymentSettings } from "@/lib/payments";
import { formatIndianMobile } from "@/lib/phone";
import { createServerClient } from "@/lib/supabase/server";

/** Checkout (Stitch 2b): the fee, the account paying, and Razorpay's own payment window. */
export default async function CheckoutPage() {
  const viewer = await getViewer();
  if (viewer.hasAccess) redirect("/my-courses");

  const supabase = await createServerClient();
  const [{ data, error }, { feePaise }] = await Promise.all([
    supabase.from("profiles").select("phone").eq("id", viewer.userId).maybeSingle(),
    getPaymentSettings(),
  ]);
  if (error) throw new Error(`Could not load profile: ${error.message}`);
  const phone = data?.phone ?? "";

  const price = formatInr(feePaise);

  return (
    <main className="mx-auto w-full max-w-[520px] pb-gutter-xl">
      <BackHeader title="Checkout" href="/" />
      <div className="flex flex-col gap-gutter-lg px-gutter-md pt-gutter-sm">
        <section aria-labelledby="summary-title" className="flex flex-col gap-gutter-md">
          <h2 id="summary-title" className="sr-only">
            Order summary
          </h2>
          <div className="flex items-start justify-between gap-gutter-md">
            <div>
              <p className="text-title-md text-on-surface">Cannalogic All-Access Pass</p>
              <p className="text-[13px] leading-[18px] text-on-surface-variant">
                One-time fee. Unlocks every course, video and resource.
              </p>
            </div>
            <p className="text-title-md tabular-nums text-on-surface">{price}</p>
          </div>
          <div className="flex items-center justify-between border-t border-outline-variant pt-3.5 text-[16px] font-bold leading-6 text-on-surface">
            <p>Total (incl. GST)</p>
            <p className="tabular-nums">{price}</p>
          </div>
        </section>

        <section aria-labelledby="account-title">
          <h2 id="account-title" className="pb-gutter-xs text-title-md text-on-surface">
            Your account
          </h2>
          <dl className="grid grid-cols-[auto_1fr] text-body-md *:py-[9px]">
            <dt className="text-on-surface-variant">Name</dt>
            <dd className="pl-3 text-right text-on-surface">{viewer.fullName}</dd>
            <dt className="text-on-surface-variant">Email</dt>
            <dd className="break-all pl-3 text-right text-on-surface">{viewer.email}</dd>
            <dt className="text-on-surface-variant">Mobile</dt>
            <dd className="pl-3 text-right tabular-nums text-on-surface">
              {phone ? formatIndianMobile(phone) : "Not added"}
            </dd>
          </dl>
        </section>

        <div className="flex flex-col gap-gutter-xs">
          <PayButton name={viewer.fullName} email={viewer.email} phone={phone} feePaise={feePaise} />
          <p className="font-body text-body-sm text-on-surface-variant">
            Payments are processed securely by Razorpay (UPI, cards and net banking). Read our{" "}
            <Link href="/refund" className="text-primary underline">
              Refund Policy
            </Link>
            .
          </p>
        </div>
      </div>
    </main>
  );
}
