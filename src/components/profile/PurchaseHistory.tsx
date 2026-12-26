"use client";

import { useState, type ReactNode } from "react";
import { Modal } from "@/components/ui/Modal";
import { formatDate, formatPaymentMethod } from "@/lib/format";
import type { ProfilePurchase } from "@/lib/library";
import { formatInr } from "@/lib/money";
import { AccountRowContent, accountRowClass } from "./AccountRow";

/** Paid purchases; each row opens its receipt. */
export function PurchaseHistory({ purchases }: { purchases: ProfilePurchase[] }) {
  const [open, setOpen] = useState<ProfilePurchase | null>(null);

  if (purchases.length === 0) {
    return (
      <p className="px-gutter-md py-gutter-sm font-body text-body-md text-on-surface-variant md:px-gutter-sm">
        No purchases yet.
      </p>
    );
  }

  // The method is unknown when the browser confirmed the payment before the webhook did.
  const method = open && formatPaymentMethod(open.method);
  return (
    <>
      <ul>
        {purchases.map((purchase) => (
          <li key={purchase.id}>
            <button type="button" onClick={() => setOpen(purchase)} className={accountRowClass}>
              <AccountRowContent
                icon="receipt_long"
                label="All-Access Pass"
                detail={[formatDate(purchase.date), formatPaymentMethod(purchase.method)].filter(Boolean).join(" · ")}
                end={<span className="font-medium tabular-nums">{formatInr(purchase.amountPaise)}</span>}
              />
            </button>
          </li>
        ))}
      </ul>

      <Modal sheet open={open !== null} title="Receipt" onClose={() => setOpen(null)}>
        {open && (
          <div>
            <p className="pb-1.5 text-title-md text-on-surface">All-Access Pass</p>
            <dl>
              {open.receiptNo && <Row label="Receipt no.">{open.receiptNo}</Row>}
              <Row label="Date">{formatDate(open.date)}</Row>
              {method && <Row label="Paid with">{method}</Row>}
              <div className="mt-1.5 flex justify-between gap-3 border-t border-outline-variant py-[9px] text-[14px] font-bold leading-5">
                <dt>Total paid</dt>
                <dd className="tabular-nums">{formatInr(open.amountPaise)}</dd>
              </div>
            </dl>
          </div>
        )}
      </Modal>
    </>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 py-[9px] text-body-md">
      <dt className="text-on-surface-variant">{label}</dt>
      <dd className="text-right tabular-nums text-on-surface">{children}</dd>
    </div>
  );
}
