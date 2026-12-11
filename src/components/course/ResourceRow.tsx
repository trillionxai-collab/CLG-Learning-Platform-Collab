"use client";

import { useState } from "react";
import { getResourceUrl } from "@/app/(learner)/actions";
import { useUnlockModal } from "@/components/course/UnlockModal";
import { Icon } from "@/components/ui/Icon";

const TYPE_ICON: Record<string, string> = {
  pdf: "picture_as_pdf",
  poster: "image",
  worksheet: "assignment",
  audio: "headphones",
};

/**
 * A resource in the sidebar. With access, the button asks the server for a
 * 5-minute signed URL: "Download" (offline download allowed) saves the file,
 * "Open" shows it in a new tab. Without access, "Unlock" shows the unlock
 * modal. The file path never reaches the client.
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
  const unlock = useUnlockModal();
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

  return (
    <li className="flex flex-col gap-gutter-xs p-gutter-md">
      <div className="flex items-center justify-between gap-gutter-sm">
        <div className="flex min-w-0 flex-1 items-center gap-gutter-sm">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary-container text-on-primary-container">
            <Icon name={TYPE_ICON[type] ?? "description"} className="text-title-md" />
          </div>
          <div className="min-w-0">
            <p className="font-title text-title-sm text-on-surface">{title}</p>
            <p className="font-body text-body-sm tabular-nums text-on-surface-variant">{meta}</p>
          </div>
        </div>
        {hasAccess ? (
          <button
            type="button"
            onClick={open}
            disabled={opening}
            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-gutter-md py-gutter-xs font-label text-label-md text-on-primary hover:bg-on-primary-container disabled:opacity-60"
          >
            <Icon name={allowDownload ? "download" : "open_in_new"} className="text-label-md" />
            {allowDownload ? "Download" : "Open"}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => unlock.open(title)}
            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-container px-gutter-sm py-gutter-xs font-label text-label-md text-on-surface hover:bg-surface-container-high"
          >
            <Icon name="lock" className="text-label-md" />
            Unlock
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="font-body text-body-sm text-error">
          {error}
        </p>
      )}
    </li>
  );
}
