"use client";

import { useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { PillButton } from "@/components/ui/PillButton";

function useCopy() {
  const [copied, setCopied] = useState(false);
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the text stays on screen to copy by hand.
    }
  }
  return { copied, copy };
}

export function CopyLink({ url }: { url: string }) {
  const { copied, copy } = useCopy();
  return (
    <PillButton icon={copied ? "check" : "content_copy"} onClick={() => copy(`https://${url}`)}>
      <span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
    </PillButton>
  );
}

const primary = "!bg-primary !text-on-primary hover:!bg-primary/90";

/** Opens the share window for a link. `icon` is the small round button on a picture row. */
export function ShareLink({
  title,
  url,
  look = "pill",
  children = "Share",
}: {
  title: string;
  url: string;
  look?: "pill" | "primary" | "icon";
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {look === "icon" ? (
        <button
          type="button"
          aria-label={`Share ${title}`}
          title="Share"
          onClick={() => setOpen(true)}
          className="tap flex h-10 w-10 items-center justify-center rounded-full text-on-surface hover:bg-surface-container-high"
        >
          <Icon name="share" size={22} />
        </button>
      ) : (
        <PillButton icon="share" className={look === "primary" ? primary : ""} onClick={() => setOpen(true)}>
          {children}
        </PillButton>
      )}
      <Modal open={open} sheet title="Share" onClose={() => setOpen(false)}>
        <ShareBody title={title} url={url} />
      </Modal>
    </>
  );
}

function ShareBody({ title, url }: { title: string; url: string }) {
  const { copied, copy } = useCopy();
  const link = `https://${url}`;
  const message = `${title}\n${link}`;
  return (
    <>
      <p className="text-body-md text-on-surface-variant">
        Anyone who signs up from this link becomes your learner.
      </p>
      <div className="flex gap-gutter-lg">
        <Target icon="chat" label="WhatsApp" color="#1fa855" href={`https://wa.me/?text=${encodeURIComponent(message)}`} />
        <Target
          icon="mail"
          label="Email"
          color="#606060"
          href={`mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(message)}`}
        />
        <Target icon="sms" label="SMS" color="#27506b" href={`sms:?&body=${encodeURIComponent(message)}`} />
      </div>
      <div className="flex items-center gap-gutter-sm rounded-md border border-outline-variant bg-surface-container-low py-gutter-sm pl-3 pr-gutter-sm">
        <span className="min-w-0 flex-1 truncate text-body-md text-on-surface">{link}</span>
        <button
          type="button"
          onClick={() => copy(link)}
          className="tap shrink-0 rounded-full bg-primary px-gutter-md py-gutter-sm font-label text-label-lg text-on-primary"
        >
          <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
    </>
  );
}

function Target({ icon, label, color, href }: { icon: string; label: string; color: string; href: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="tap flex w-16 flex-col items-center gap-gutter-sm rounded">
      <span className="flex h-14 w-14 items-center justify-center rounded-full text-surface" style={{ backgroundColor: color }}>
        <Icon name={icon} filled size={26} />
      </span>
      <span className="text-body-sm text-on-surface">{label}</span>
    </a>
  );
}

/** A ready message the affiliate can change before sending it on WhatsApp. */
export function SendReminder({ name, message }: { name: string; message: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(message);
  return (
    <>
      <PillButton icon="chat" className={primary} onClick={() => setOpen(true)}>
        Send reminder
      </PillButton>
      <Modal open={open} sheet title={`Remind ${name}`} onClose={() => setOpen(false)}>
        <textarea
          aria-label="Message"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="w-full rounded-md border border-outline-variant p-3 text-[16px] leading-6 text-on-surface focus:border-primary focus:outline-none md:text-body-md"
        />
        <a
          href={`https://wa.me/?text=${encodeURIComponent(text)}`}
          target="_blank"
          rel="noreferrer"
          className="tap self-end rounded-full bg-primary px-5 py-2.5 font-label text-label-lg text-on-primary"
        >
          Open WhatsApp
        </a>
      </Modal>
    </>
  );
}
