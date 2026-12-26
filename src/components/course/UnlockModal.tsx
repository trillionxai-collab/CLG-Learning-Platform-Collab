"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { TapLink } from "@/components/ui/TapLink";
import { formatInr } from "@/lib/money";

const UnlockContext = createContext<{ open: (itemName: string) => void } | null>(null);

/** Opens the "Platform Access Required" modal for a locked item. */
export function useUnlockModal() {
  const context = useContext(UnlockContext);
  if (!context) throw new Error("useUnlockModal needs an UnlockModalProvider");
  return context;
}

/**
 * Owns the "Platform Access Required" modal (Stitch screen 4). It starts open
 * when `initialItem` is set (a locked lesson opened by URL); locked resources
 * open it through `useUnlockModal().open(name)`. Built on the native
 * `<dialog>`, which gives the focus trap, Escape and backdrop.
 */
export function UnlockModalProvider({
  initialItem = null,
  feePaise,
  children,
}: {
  initialItem?: string | null;
  feePaise: number;
  children: ReactNode;
}) {
  const [item, setItem] = useState<string | null>(initialItem);
  const [lastItem, setLastItem] = useState(initialItem ?? "This material");
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (item && !dialog.open) dialog.showModal();
    if (!item && dialog.open) dialog.close();
  }, [item]);

  const value = useMemo(
    () => ({
      open: (name: string) => {
        setLastItem(name);
        setItem(name);
      },
    }),
    [],
  );

  return (
    <UnlockContext.Provider value={value}>
      {children}
      <dialog
        ref={dialogRef}
        aria-labelledby="unlock-modal-title"
        onClose={() => setItem(null)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setItem(null);
        }}
        className="m-auto w-full max-w-md rounded-md border border-outline-variant bg-surface p-0 text-on-surface shadow-lg backdrop:bg-on-surface/50"
      >
        <div className="flex flex-col gap-gutter-md p-gutter-lg">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-gutter-xs text-primary">
              <Icon name="lock" className="text-title-md" />
              <h2 id="unlock-modal-title" className="font-headline text-headline-sm text-on-surface">
                Platform Access Required
              </h2>
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={() => setItem(null)}
              className="flex h-9 w-9 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container"
            >
              <Icon name="close" className="text-title-md" />
            </button>
          </div>
          <p className="font-body text-body-md text-on-surface-variant">
            <span className="font-medium text-on-surface">{lastItem}</span> is part of the Cannalogic
            All-Access Pass. Pay a single platform fee to unlock all courses, videos, and downloadable
            resources.
          </p>
          <div className="flex items-center justify-end gap-gutter-sm">
            <button
              type="button"
              onClick={() => setItem(null)}
              className="rounded-full bg-surface-container px-gutter-md py-gutter-xs font-label text-label-lg text-on-surface hover:bg-surface-container-high"
            >
              Cancel
            </button>
            <TapLink
              href="/checkout"
              className="rounded-full bg-primary px-gutter-md py-gutter-xs font-label text-label-lg text-on-primary hover:bg-on-primary-container"
            >
              Unlock All ({formatInr(feePaise)})
            </TapLink>
          </div>
        </div>
      </dialog>
    </UnlockContext.Provider>
  );
}
