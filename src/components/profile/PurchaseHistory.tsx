"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { formatDate, formatPaymentMethod, purchaseLine } from "@/lib/format";
import { formatInr } from "@/lib/money";
import type { ProfilePurchase } from "@/lib/library";

/** Paid purchases; each row opens its receipt. */
export function PurchaseHistory({ purchases }: { purchases: ProfilePurchase[] }) {
  const [open, setOpen] = useState<ProfilePurchase | null>(null);

  if (purchases.length === 0) {
    return (
      <p className="rounded-md border border-outline-variant p-gutter-md font-body text-body-md text-on-surface-variant">
        No purchases yet.
      </p>
    );
  }

  const method = open ? formatPaymentMethod(open.method) : null;
  return (
    <>
      <ul className="divide-y divide-outline-variant rounded-md border border-outline-variant">
        {purchases.map((purchase) => (
          <li key={purchase.id}>
            <button
              type="button"
              onClick={() => setOpen(purchase)}
              className="flex w-full items-center justify-between gap-gutter-md p-gutter-md text-left hover:bg-surface-container-low"
            >
              <span>
                <span className="block font-title text-title-sm text-on-surface">
                  Cannalogic All-Access Pass
                </span>
                <span className="block font-body text-body-sm tabular-nums text-on-surface-variant">
                  {purchaseLine(purchase)}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-gutter-xs">
                <span className="font-title text-title-sm tabular-nums text-on-surface">
                  {formatInr(purchase.amountPaise)}
                </span>
                <Icon name="chevron_right" className="text-title-md text-on-surface-variant" />
              </span>
            </button>
          </li>
        ))}
      </ul>

      <Modal open={open !== null} title="Order Receipt" onClose={() => setOpen(null)}>
        {open && (
          <dl className="flex flex-col gap-gutter-sm rounded-md border border-outline-variant p-gutter-md">
            <p className="font-title text-title-sm text-on-surface">Cannalogic All-Access Pass</p>
            {open.receiptNo && (
              <Row label="Receipt No">
                <span className="font-mono text-mono-sm tabular-nums">{open.receiptNo}</span>
              </Row>
            )}
            <Row label="Date">{formatDate(open.date)}</Row>
            {method && <Row label="Payment Method">{method}</Row>}
            <div className="flex items-center justify-between gap-gutter-sm border-t border-outline-variant pt-gutter-sm">
              <dt className="font-title text-title-sm text-on-surface">Total Paid</dt>
              <dd className="font-title text-title-md tabular-nums text-primary">
                {formatInr(open.amountPaise)}
              </dd>
            </div>
          </dl>
        )}
      </Modal>
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-gutter-sm">
      <dt className="font-body text-body-sm text-on-surface-variant">{label}</dt>
      <dd className="text-right font-body text-body-sm tabular-nums text-on-surface">{children}</dd>
    </div>
  );
}
