"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";

/**
 * Dialog on the native `<dialog>` (focus trap, Escape, backdrop). The
 * children mount only while open, so a form inside starts fresh each time.
 * A Modal may open another Modal (the crop window inside a form).
 */
export function Modal({
  open,
  title,
  onClose,
  wide = false,
  sheet = false,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  /** A wider dialog, for a video player. */
  wide?: boolean;
  /** On phones it slides up from the bottom, as wide as the screen. */
  sheet?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // Bumped when the browser closes the dialog by itself (Chrome does on a
  // second Escape): if the owner keeps it open (a form asking first), show it again.
  const [closedByBrowser, setClosedByBrowser] = useState(0);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open, closedByBrowser]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      // React passes a nested dialog's close event up the tree: only react to our own.
      onClose={(event) => {
        if (event.target !== event.currentTarget) return;
        onClose();
        setClosedByBrowser((n) => n + 1);
      }}
      // Escape asks the owner (a form may want to confirm) instead of closing at once.
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={`m-auto w-full ${wide ? "max-w-4xl" : "max-w-md"} rounded-md border border-outline-variant bg-surface p-0 text-on-surface shadow-lg backdrop:bg-on-surface/50 ${
        sheet
          ? "open:sheet-in max-md:mb-0 max-md:max-w-none max-md:rounded-b-none max-md:rounded-t-lg max-md:border-0 max-md:pb-[env(safe-area-inset-bottom)]"
          : ""
      }`}
    >
      {open && (
        <div className="flex flex-col gap-gutter-md p-gutter-lg">
          <div className="flex items-center justify-between">
            <h2 id={titleId} className="font-headline text-headline-sm text-on-surface">
              {title}
            </h2>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container"
            >
              <Icon name="close" className="text-title-md" />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
