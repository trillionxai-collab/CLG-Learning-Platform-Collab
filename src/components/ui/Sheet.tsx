"use client";

import { useEffect, useEffectEvent, useId, useRef, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";

/**
 * More about what is on screen, without leaving it. Phones: slides up under
 * the video, which keeps playing. Computers: opens in place as a grey box. The
 * rest of the page stays usable. X and Escape close it, and the button that
 * opened it gets the focus back.
 */
export function Sheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const close = useRef<HTMLButtonElement>(null);
  const requestClose = useEffectEvent(onClose);

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement;
    close.current?.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) => {
      // A pop-up on top of the sheet closes first.
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) requestClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      className="sheet-in flex flex-col max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:top-[calc(3rem+56.25vw)] md:max-lg:top-[calc(3.5rem+56.25vw)] max-lg:z-20 max-lg:rounded-t-lg max-lg:bg-surface max-lg:shadow-[0_-1px_0_var(--color-outline-variant)] max-lg:landscape:top-12 lg:rounded-md lg:bg-surface-container"
    >
      <div className="flex shrink-0 items-center justify-between py-gutter-xs pl-gutter-md pr-gutter-sm">
        <h2 id={titleId} className="text-[18px] font-bold leading-6 text-on-surface">
          {title}
        </h2>
        <button
          ref={close}
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="tap flex h-10 w-10 items-center justify-center rounded-full text-on-surface hover:bg-surface-container-high"
        >
          <Icon name="close" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-gutter-md">{children}</div>
    </div>
  );
}
