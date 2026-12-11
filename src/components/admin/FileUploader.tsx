"use client";

import { useId, useState, type ReactNode } from "react";
import { DropZone } from "@/components/admin/DropZone";
import { FileCard } from "@/components/admin/FileCard";
import { objectPath } from "@/lib/content-utils";
import { formatBytes } from "@/lib/format";
import { uploadFile } from "@/lib/storage";

export type UploadedFile = { path: string; fileName: string; sizeBytes: number };

/** "PDF • 2.4 MB" from the file's extension. */
function badgeFor(name: string, size: number): string {
  const ext = /\.([a-z0-9]{1,8})$/i.exec(name)?.[1]?.toUpperCase() ?? "FILE";
  return `${ext} • ${formatBytes(size)}`;
}

/**
 * AD2c's file side: the file card for the current or new file, and a drop
 * zone under it. A dropped or picked file goes from the browser straight to
 * the private `resources` bucket at `{folder}/{uuid}.{ext}`; our server
 * never sees the bytes. Files over `maxBytes` are refused before any request.
 */
export function FileUploader({
  label,
  folder,
  accept,
  maxBytes,
  hint,
  current,
  media,
  icon,
  onUploaded,
  onCleared,
  onBusyChange,
}: {
  /** The file input's accessible name. */
  label: string;
  /** The course id, or "standalone". */
  folder: string;
  accept: string;
  maxBytes: number;
  hint: string;
  /** The saved file, shown until another is picked. */
  current: UploadedFile | null;
  /** The card's preview (the cover), if any. */
  media?: ReactNode;
  icon?: string;
  onUploaded: (file: UploadedFile) => void;
  onCleared?: () => void;
  /** True while an upload is running: the form should not be saved yet. */
  onBusyChange?: (busy: boolean) => void;
}) {
  const inputId = useId();
  const [file, setFile] = useState<{ name: string; size: number } | null>(null);
  const [percent, setPercent] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  async function choose(chosen: File) {
    setError("");
    setPercent(0);
    setFile(null);
    onCleared?.();
    if (chosen.size > maxBytes) {
      setError(`File must be ${formatBytes(maxBytes)} or smaller`);
      return;
    }

    setFile({ name: chosen.name, size: chosen.size });
    const path = objectPath(folder, chosen.name, crypto.randomUUID());
    setUploading(true);
    onBusyChange?.(true);
    try {
      await uploadFile("resources", path, chosen, setPercent);
      setPercent(100);
      onUploaded({ path, fileName: chosen.name, sizeBytes: chosen.size });
    } catch (e) {
      setFile(null);
      setError(e instanceof Error && e.message ? e.message : "Upload failed. Try again.");
    } finally {
      setUploading(false);
      onBusyChange?.(false);
    }
  }

  const shown = file ?? (current ? { name: current.fileName, size: current.sizeBytes } : null);

  return (
    <>
      {shown && (
        <FileCard
          name={shown.name}
          sizeBytes={shown.size}
          badge={badgeFor(shown.name, shown.size)}
          media={media}
          icon={icon}
          percent={percent}
          state={file ? (uploading ? "uploading" : "done") : "saved"}
          onReplace={uploading ? undefined : () => document.getElementById(inputId)?.click()}
        />
      )}
      <DropZone
        id={inputId}
        label={label}
        accept={accept}
        title="Drop a new file or click to browse"
        hint={hint}
        compact={shown !== null}
        disabled={uploading}
        onFile={(chosen) => void choose(chosen)}
      />
      {error && (
        <p role="alert" className="font-body text-body-sm text-error">
          {error}
        </p>
      )}
    </>
  );
}
