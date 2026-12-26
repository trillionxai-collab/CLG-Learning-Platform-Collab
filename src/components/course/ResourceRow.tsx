"use client";

import { useState } from "react";
import { getResourceUrl } from "@/app/(learner)/actions";
import { useUnlock } from "@/components/course/UnlockModal";
import { Icon } from "@/components/ui/Icon";

const TYPE_ICON: Record<string, string> = {
  pdf: "picture_as_pdf",
  poster: "image",
  worksheet: "assignment",
  audio: "headphones",
};

/**
 * One file in the Resources panel; the whole row is the button. With access it
 * asks the server for a 5-minute signed URL, which saves the file (offline
 * download allowed) or shows it in a new tab. Without access it opens the
 * unlock pop-up. The file path never reaches the client.
 */
export function ResourceRow({
  id,
  title,
  type,
  meta,
  hasAccess,
  allowDownload = false,
}: {
  id: string;
  title: string;
  type: string;
  meta: string;
  hasAccess: boolean;
  /** Label only: the server decides whether the URL downloads. */
  allowDownload?: boolean;
}) {
  const unlock = useUnlock();
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function open() {
    setError(null);
    setOpening(true);
    // Open the tab inside the click so popup blockers allow it, then point it
    // at the signed URL once the server has answered. A download needs no tab:
    // the browser saves the file and stays on this page.
    const tab = allowDownload ? null : window.open("about:blank", "_blank");
    try {
      const { url, download } = await getResourceUrl(id);
      if (download || !tab) {
        tab?.close();
        window.location.href = url;
      } else tab.location.href = url;
    } catch {
      tab?.close();
      setError("Couldn't open this file. Please try again.");
    } finally {
      setOpening(false);
    }
  }

  const action = !hasAccess ? "Unlock" : allowDownload ? "Download" : "Open";
  return (
    <li>
      <button
        type="button"
        aria-label={`${action} ${title}`}
        disabled={opening}
        onClick={hasAccess ? open : () => unlock.open(title)}
        className="tap flex w-full items-center gap-3.5 px-gutter-md py-2.5 text-left text-on-surface hover:bg-surface-container disabled:opacity-60 lg:hover:bg-surface-container-high"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-primary-container text-primary">
          <Icon name={TYPE_ICON[type] ?? "description"} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-title text-title-sm">{title}</span>
          <span className="block font-body text-body-sm tabular-nums text-on-surface-variant">{meta}</span>
        </span>
        <Icon name={!hasAccess ? "lock" : allowDownload ? "download" : "open_in_new"} />
      </button>
      {error && (
        <p role="alert" className="px-gutter-md pb-gutter-sm font-body text-body-sm text-error">
          {error}
        </p>
      )}
    </li>
  );
}
