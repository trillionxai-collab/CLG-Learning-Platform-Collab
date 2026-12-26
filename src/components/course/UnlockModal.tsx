"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { formatInr } from "@/lib/money";

const UnlockContext = createContext<{ open: (itemName: string) => void } | null>(null);

/** Opens the "Unlock every course" pop-up for a locked lesson or file. */
export function useUnlock() {
  const context = useContext(UnlockContext);
  if (!context) throw new Error("useUnlock needs an UnlockProvider");
  return context;
}

/** Owns the unlock pop-up. It slides up from the bottom on phones. */
export function UnlockProvider({ feePaise, children }: { feePaise: number; children: ReactNode }) {
  const [item, setItem] = useState<string | null>(null);
  const value = useMemo(() => ({ open: setItem }), []);
  const close = () => setItem(null);

  return (
    <UnlockContext.Provider value={value}>
      {children}
      <Modal sheet open={item !== null} title="Unlock every course" onClose={close}>
        <p className="font-body text-[14px] leading-[21px] text-on-surface">
          <span className="font-medium">{item}</span> is part of the All-Access Pass. Pay once to open every course,
          video and resource.
        </p>
        <div className="flex flex-col gap-gutter-sm">
          <ButtonLink href="/checkout" className="w-full py-[11px]">
            Unlock all for {formatInr(feePaise)}
          </ButtonLink>
          <button
            type="button"
            onClick={close}
            className="tap rounded-full bg-surface-container py-[11px] font-label text-label-lg text-on-surface hover:bg-surface-container-high"
          >
            Not now
          </button>
        </div>
      </Modal>
    </UnlockContext.Provider>
  );
}
