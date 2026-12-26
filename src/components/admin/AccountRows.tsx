"use client";

import { useState, type ReactNode } from "react";
import { ContactForm } from "@/components/profile/ContactForm";
import { PasswordForm } from "@/components/profile/PasswordForm";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";

/** The admin profile's two rows; each opens the learner's form in a pop-up. */
export function AccountRows(contact: { email: string; emailVerified: boolean; phone: string | null }) {
  return (
    <section className="divide-y divide-outline-variant overflow-hidden rounded-md border border-outline-variant">
      <DialogRow icon="mail" label="Email & Mobile">
        {(close) => <ContactForm {...contact} onClose={close} />}
      </DialogRow>
      <DialogRow icon="lock" label="Security & Password" title="Change Password">
        {(close) => <PasswordForm onClose={close} />}
      </DialogRow>
    </section>
  );
}

function DialogRow({
  icon,
  label,
  title = label,
  children,
}: {
  icon: string;
  label: string;
  title?: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center justify-between gap-gutter-md p-gutter-md text-left hover:bg-surface-container-low"
      >
        <span className="flex items-center gap-gutter-sm">
          <Icon name={icon} className="text-title-md text-on-surface-variant" />
          <span className="font-body text-body-md text-on-surface">{label}</span>
        </span>
        <Icon name="chevron_right" className="text-title-md text-on-surface-variant" />
      </button>
      <Modal open={open} title={title} onClose={close}>
        {children(close)}
      </Modal>
    </>
  );
}
