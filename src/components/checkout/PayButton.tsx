"use client";

import Script from "next/script";
import { useState } from "react";
import { confirmCheckout, startCheckout } from "@/app/(learner)/actions";
import { formatInr } from "@/lib/money";

type RazorpaySuccess = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

type RazorpayOptions = {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  image: string;
  order_id: string;
  prefill: { name: string; email: string; contact: string };
  theme: { color: string };
  handler: (response: RazorpaySuccess) => void;
  modal: { ondismiss: () => void };
};

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => { open: () => void };
  }
}

/**
 * "Pay ₹…": creates the order on the server, then opens Razorpay Standard
 * Checkout (script loaded here only), which collects UPI, card or net banking
 * itself. On success the signed result goes to `confirmCheckout`; if that
 * fails the webhook still unlocks access once the payment is captured.
 */
export function PayButton({
  name,
  email,
  phone,
  feePaise,
}: {
  name: string;
  email: string;
  phone: string;
  feePaise: number;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function pay() {
    setBusy(true);
    setMessage(null);
    try {
      if (!window.Razorpay) throw new Error("Payment window is still loading. Please try again.");
      const order = await startCheckout();
      if (!order) return; // redirected: already has access

      const checkout = new window.Razorpay({
        key: order.keyId,
        amount: order.amountPaise,
        currency: "INR",
        name: "Cannalogic",
        description: "All-Access Pass",
        image: `${window.location.origin}/logo-checkout.png`,
        order_id: order.orderId,
        prefill: { name, email, contact: phone },
        theme: { color: "#126845" },
        handler: (response) => {
          setMessage("Confirming your payment…");
          confirmCheckout({
            orderId: response.razorpay_order_id,
            paymentId: response.razorpay_payment_id,
            signature: response.razorpay_signature,
          }).catch(() => {
            setBusy(false);
            setMessage(
              "We couldn't confirm your payment yet. If money was deducted, your access will unlock shortly. Refresh in a minute.",
            );
          });
        },
        modal: { ondismiss: () => setBusy(false) },
      });
      checkout.open();
    } catch (error) {
      setBusy(false);
      setMessage(error instanceof Error ? error.message : "Something went wrong. Please try again.");
    }
  }

  return (
    <div className="flex flex-col gap-gutter-sm">
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" />
      <button
        type="button"
        onClick={pay}
        disabled={busy}
        className="tap w-full rounded-full bg-primary px-gutter-lg py-[11px] font-label text-label-lg text-on-primary transition-colors hover:bg-on-primary-container disabled:opacity-60"
      >
        Pay {formatInr(feePaise)}
      </button>
      <p role="status" aria-live="polite" className="min-h-5 font-body text-body-sm text-on-surface-variant">
        {message}
      </p>
    </div>
  );
}
