import Link from "next/link";
import { redirect } from "next/navigation";
import { PayButton } from "@/components/checkout/PayButton";
import { Icon } from "@/components/ui/Icon";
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
    <main className="mx-auto flex w-full max-w-xl flex-col gap-gutter-lg px-gutter-md py-gutter-lg">
      <h1 className="font-headline text-headline-lg text-on-surface">Checkout</h1>

      <section aria-labelledby="summary-title" className="flex flex-col gap-gutter-md rounded-md border border-outline-variant p-gutter-md">
        <h2 id="summary-title" className="font-title text-title-md text-on-surface">
          Order summary
        </h2>
        <div className="flex items-start justify-between gap-gutter-md">
          <div className="flex items-start gap-gutter-sm">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-container text-primary">
              <Icon name="lock_open" className="text-title-md" />
            </span>
            <div>
              <p className="font-title text-title-md text-on-surface">Cannalogic All-Access Pass</p>
              <p className="font-body text-body-sm text-on-surface-variant">
                One-time fee. Unlocks every course, video and resource.
              </p>
            </div>
          </div>
          <p className="font-title text-title-md text-on-surface">{price}</p>
        </div>
        <div className="flex items-center justify-between border-t border-outline-variant pt-gutter-md">
          <p className="font-title text-title-md text-on-surface">Total (incl. GST)</p>
          <p className="font-headline text-headline-sm text-on-surface">{price}</p>
        </div>
      </section>

      <section aria-labelledby="account-title" className="flex flex-col gap-gutter-sm rounded-md border border-outline-variant p-gutter-md">
        <h2 id="account-title" className="font-title text-title-md text-on-surface">
          Your account
        </h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-gutter-md gap-y-gutter-xs font-body text-body-md">
          <dt className="text-on-surface-variant">Name</dt>
          <dd className="text-on-surface">{viewer.fullName}</dd>
          <dt className="text-on-surface-variant">Email</dt>
          <dd className="break-all text-on-surface">{viewer.email}</dd>
          <dt className="text-on-surface-variant">Mobile</dt>
          <dd className="text-on-surface">{phone ? formatIndianMobile(phone) : "Not added"}</dd>
        </dl>
      </section>

      <PayButton name={viewer.fullName} email={viewer.email} phone={phone} feePaise={feePaise} />

      <p className="font-body text-body-sm text-on-surface-variant">
        Payments are processed securely by Razorpay (UPI, cards and net banking). Read our{" "}
        <Link href="/refund" className="text-primary underline">
          Refund Policy
        </Link>
        .
      </p>
    </main>
  );
}
