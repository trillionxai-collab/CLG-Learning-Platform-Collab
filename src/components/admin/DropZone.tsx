"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { acceptsFile } from "@/lib/content-utils";

/**
 * A dashed box that takes a file by drag-and-drop or by click (it is the
 * label of a hidden file input). Dropped files skip the browser's `accept`
 * filter, so a file of another type is refused here, before `onFile`. While
 * it is mounted, a drop that misses the box does nothing instead of opening
 * the file in the tab.
 */
export function DropZone({
  id,
  label,
  accept,
  title,
  hint,
  icon = "upload_file",
  disabled = false,
  compact = false,
  onFile,
}: {
  id: string;
  /** The input's accessible name, e.g. "Resource file". */
  label: string;
  accept: string;
  title: string;
  hint: string;
  icon?: string;
  disabled?: boolean;
  compact?: boolean;
  onFile: (file: File) => void;
}) {
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const ignore = (event: DragEvent) => event.preventDefault();
    window.addEventListener("dragover", ignore);
    window.addEventListener("drop", ignore);
    return () => {
      window.removeEventListener("dragover", ignore);
      window.removeEventListener("drop", ignore);
    };
  }, []);

  function take(file: File | undefined) {
    setError("");
    if (!file || disabled) return;
    if (!acceptsFile(accept, file)) {
      setError("This file type isn't supported");
      return;
    }
    onFile(file);
  }

  function enter(event: React.DragEvent) {
    event.preventDefault();
    if (!disabled) setOver(true);
  }

  return (
    <div className="flex flex-col gap-gutter-xs">
      <label
        htmlFor={id}
        onDragEnter={enter}
        onDragOver={enter}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          take(event.dataTransfer.files[0]);
        }}
        className={`flex flex-col items-center justify-center gap-gutter-xs rounded-md border border-dashed px-gutter-md text-center transition-colors ${
          compact ? "py-gutter-md" : "aspect-video py-gutter-lg"
        } ${
          disabled
            ? "cursor-not-allowed border-outline-variant opacity-60"
            : over
              ? "cursor-pointer border-primary bg-primary-container"
              : "cursor-pointer border-outline hover:bg-surface-container-low"
        }`}
      >
        <Icon name={icon} className={`${compact ? "text-title-md" : "text-headline-md"} text-on-surface-variant`} />
        <span className="font-body text-body-md text-on-surface">{title}</span>
        <span className="font-body text-body-sm text-on-surface-variant">{hint}</span>
      </label>
      <input
        id={id}
        type="file"
        accept={accept}
        aria-label={label}
        disabled={disabled}
        onChange={(event) => {
          take(event.target.files?.[0]);
          event.target.value = "";
        }}
        className="sr-only"
      />
      {error && (
        <p role="alert" className="font-body text-body-sm text-error">
          {error}
        </p>
      )}
    </div>
  );
}
