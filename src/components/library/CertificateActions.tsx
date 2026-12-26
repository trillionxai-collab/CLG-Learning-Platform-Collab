"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { certificateFile } from "@/lib/certificate-pdf";
import type { CertificateDetails } from "@/lib/library";

function download(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  // Phones read the file a moment after the tap.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Opens the phone's share menu with the PDF; where files can't be shared, downloads it instead. */
async function share(file: File) {
  if (!navigator.canShare?.({ files: [file] })) return download(file);
  try {
    await navigator.share({ files: [file] });
  } catch (error) {
    // Closing the menu is not a failure.
    if (!(error instanceof DOMException && error.name === "AbortError")) download(file);
  }
}

/**
 * Download and Share. The PDF is made as soon as the page opens, because an
 * iPhone only opens its share menu straight after a tap.
 */
export function CertificateActions({ certificate }: { certificate: CertificateDetails }) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let open = true;
    certificateFile(certificate).then(
      (made) => open && setFile(made),
      () => {}, // the tap tries again, and says so if that fails too
    );
    return () => {
      open = false;
    };
  }, [certificate]);

  async function withFile(action: (file: File) => void | Promise<void>) {
    if (busy) return;
    setFailed(false);
    setBusy(true);
    try {
      const ready = file ?? (await certificateFile(certificate));
      setFile(ready);
      await action(ready);
    } catch (error) {
      console.error(error);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const button =
    "tap flex w-full items-center justify-center gap-1.5 rounded-full px-gutter-md py-[11px] font-label text-label-lg disabled:opacity-60";
  return (
    <div className="flex flex-col gap-gutter-sm">
      <button
        type="button"
        disabled={busy}
        onClick={() => withFile(download)}
        className={`${button} bg-primary text-on-primary hover:bg-on-primary-container`}
      >
        <Icon name="download" size={20} />
        Download certificate
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => withFile(share)}
        className={`${button} bg-surface-container text-on-surface hover:bg-surface-container-high`}
      >
        <Icon name="share" size={20} />
        Share certificate
      </button>
      {failed && (
        <p role="alert" className="text-center font-body text-body-sm text-error">
          Couldn&apos;t make the PDF. Check your connection and try again.
        </p>
      )}
    </div>
  );
}
