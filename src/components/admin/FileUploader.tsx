"use client";

import { useId, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { objectPath } from "@/lib/content-utils";
import { formatBytes } from "@/lib/format";
import { uploadFile } from "@/lib/storage";

export type UploadedFile = { path: string; fileName: string; sizeBytes: number };

/**
 * Picks a file and uploads it from the browser to Storage (`resources` or
 * `thumbnails`) at `{folder}/{uuid}.{ext}`; our server never sees the bytes.
 * Files over `maxBytes` are refused before any request. `onUploaded` gets the
 * path to pass to the save action.
 */
export function FileUploader({
  label,
  bucket,
  folder,
  accept,
  maxBytes,
  hint,
  onUploaded,
  onCleared,
  onBusyChange,
}: {
  label: string;
  bucket: "resources" | "thumbnails";
  /** The course id, or "standalone". */
  folder: string;
  accept: string;
  maxBytes: number;
  hint?: string;
  onUploaded: (file: UploadedFile) => void;
  onCleared?: () => void;
  /** True while an upload is running: the form should not be saved yet. */
  onBusyChange?: (busy: boolean) => void;
}) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; size: number } | null>(null);
  const [percent, setPercent] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  async function choose(chosen: File | undefined) {
    setError("");
    setDone(false);
    setPercent(0);
    onCleared?.();
    if (!chosen) {
      setFile(null);
      return;
    }
    setFile({ name: chosen.name, size: chosen.size });
    if (chosen.size > maxBytes) {
      setError(`File must be ${formatBytes(maxBytes)} or smaller`);
      if (input.current) input.current.value = "";
      return;
    }

    const path = objectPath(folder, chosen.name, crypto.randomUUID());
    setUploading(true);
    onBusyChange?.(true);
    try {
      await uploadFile(bucket, path, chosen, setPercent);
      setPercent(100);
      setDone(true);
      onUploaded({ path, fileName: chosen.name, sizeBytes: chosen.size });
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Upload failed. Try again.");
    } finally {
      setUploading(false);
      onBusyChange?.(false);
    }
  }

  return (
    <div className="flex flex-col gap-gutter-xs">
      <label htmlFor={inputId} className="font-label text-label-lg text-on-surface">
        {label}
      </label>
      <label
        htmlFor={inputId}
        className="flex cursor-pointer flex-col items-center gap-gutter-xs rounded-md border border-dashed border-outline px-gutter-md py-gutter-lg text-center hover:bg-surface-container-low"
      >
        <Icon name="upload_file" className="text-headline-md text-on-surface-variant" />
        <span className="font-body text-body-md text-on-surface">Drop a new file or click to browse</span>
        {hint && <span className="font-body text-body-sm text-on-surface-variant">{hint}</span>}
      </label>
      <input
        ref={input}
        id={inputId}
        type="file"
        accept={accept}
        disabled={uploading}
        onChange={(event) => void choose(event.target.files?.[0])}
        className="sr-only"
      />

      {file && (
        <div className="flex items-center gap-gutter-sm rounded-md bg-surface-container-low p-gutter-sm">
          <Icon name="description" className="text-title-md text-on-surface-variant" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-title text-title-sm text-on-surface">{file.name}</p>
            <p className="font-body text-body-sm tabular-nums text-on-surface-variant">
              {formatBytes(file.size)}
              {uploading && ` • Uploading ${percent}%`}
              {done && " • Upload complete (100%)"}
            </p>
            {uploading && (
              <div
                role="progressbar"
                aria-label={`Uploading ${file.name}`}
                aria-valuenow={percent}
                aria-valuemin={0}
                aria-valuemax={100}
                className="mt-gutter-xs h-1 overflow-hidden rounded-full bg-surface-container-high"
              >
                <div className="h-full bg-primary transition-[width]" style={{ width: `${percent}%` }} />
              </div>
            )}
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="font-body text-body-sm text-error">
          {error}
        </p>
      )}
    </div>
  );
}
