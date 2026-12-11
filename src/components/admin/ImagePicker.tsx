"use client";

import { useCallback, useId, useRef, useState } from "react";
import { CropDialog } from "@/components/admin/CropDialog";
import { DropZone } from "@/components/admin/DropZone";
import { labelClass } from "@/components/admin/Field";
import { Icon } from "@/components/ui/Icon";
import { MAX_SOURCE_BYTES, type Crop, type PendingImage, type PickedImage } from "@/lib/image-crop";
import { loadImage, renderCrop, shrinkSource } from "@/lib/image-render";
import { publicUrl } from "@/lib/storage";

const ACCEPT = ["image/jpeg", "image/png", "image/webp"];
const smallButton =
  "inline-flex items-center gap-1 rounded-full border border-outline-variant px-gutter-md py-gutter-xs font-label text-label-md text-on-surface hover:bg-surface-container disabled:opacity-50";

/** What the crop dialog is working on. */
type Cropping = {
  src: string;
  /** The picked file or the pending source, when cropping a blob. */
  blob: Blob | null;
  /** The stored source, when re-cropping an uploaded image. */
  sourcePath: string | null;
  initialCrop: Crop | null;
};

/** An <img> for a Blob; the object URL lives as long as the element shows that blob. */
export function BlobImage({ blob, alt }: { blob: Blob; alt: string }) {
  const ref = useCallback(
    (img: HTMLImageElement | null) => {
      if (!img) return;
      const url = URL.createObjectURL(blob);
      img.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [blob],
  );
  // eslint-disable-next-line @next/next/no-img-element -- a local blob, nothing to optimise
  return <img ref={ref} alt={alt} className="absolute inset-0 h-full w-full object-cover" />;
}

/**
 * One 16:9 image field (course or lesson thumbnail, resource cover). Picking
 * a file opens the crop dialog; the result stays in the browser as a
 * `PendingImage` until the form saves (see `saveWithImage`). "Adjust crop"
 * re-opens the original at the last crop, so nothing has to be uploaded again.
 */
export function ImagePicker({
  label,
  optional = false,
  current,
  pending,
  onChange,
}: {
  label: string;
  optional?: boolean;
  /** The saved image, if any. */
  current: PickedImage | null;
  /** A cropped image not saved yet. */
  pending: PendingImage | null;
  onChange: (pending: PendingImage | null) => void;
}) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [cropping, setCropping] = useState<Cropping | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const hasImage = pending !== null || current !== null;
  const fieldLabel = optional ? `${label} (optional)` : label;

  function choose(file: File | undefined) {
    if (input.current) input.current.value = "";
    setError("");
    if (!file) return;
    if (!ACCEPT.includes(file.type)) {
      setError("This file type isn't supported");
      return;
    }
    if (file.size > MAX_SOURCE_BYTES) {
      setError("Image must be 20 MB or smaller");
      return;
    }
    setCropping({ src: URL.createObjectURL(file), blob: file, sourcePath: null, initialCrop: null });
  }

  function adjust() {
    setError("");
    if (pending?.source) {
      setCropping({ src: URL.createObjectURL(pending.source), blob: pending.source, sourcePath: null, initialCrop: pending.crop });
      return;
    }
    const sourcePath = pending?.sourcePath ?? current?.sourcePath ?? current?.path;
    if (!sourcePath) return;
    setCropping({
      src: publicUrl("thumbnails", sourcePath),
      blob: null,
      sourcePath,
      initialCrop: pending?.crop ?? current?.crop ?? null,
    });
  }

  function close() {
    if (cropping?.src.startsWith("blob:")) URL.revokeObjectURL(cropping.src);
    setCropping(null);
  }

  async function apply(crop: Crop) {
    if (!cropping) return;
    setBusy(true);
    try {
      const img = await loadImage(cropping.src);
      const output = await renderCrop(img, crop);
      if (cropping.blob) {
        // A new file is shrunk once; re-cropping a pending image keeps its source.
        const source = cropping.blob === pending?.source ? pending.source : await shrinkSource(img);
        onChange({ output, source, sourcePath: null, crop });
      } else {
        onChange({ output, source: null, sourcePath: cropping.sourcePath, crop });
      }
    } catch {
      setError("Could not read this image. Try another file.");
    } finally {
      setBusy(false);
      close();
    }
  }

  return (
    <div className="flex w-full max-w-md flex-col gap-gutter-xs">
      <p className={labelClass}>{fieldLabel}</p>
      {hasImage ? (
        <>
          <input
            ref={input}
            id={inputId}
            type="file"
            accept={ACCEPT.join(",")}
            aria-label={fieldLabel}
            onChange={(event) => choose(event.target.files?.[0])}
            className="sr-only"
          />
          {/* Dropping another image on the preview replaces it, like "Replace image". */}
          <div
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              choose(event.dataTransfer.files[0]);
            }}
            className="relative aspect-video w-full overflow-hidden rounded-md bg-surface-container"
          >
            {pending ? (
              <BlobImage blob={pending.output} alt={label} />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- CDN image, shown as is
              <img src={publicUrl("thumbnails", current!.path)} alt={label} className="absolute inset-0 h-full w-full object-cover" />
            )}
          </div>
        </>
      ) : (
        <DropZone
          id={inputId}
          label={fieldLabel}
          accept={ACCEPT.join(",")}
          title="Drop an image or click to browse"
          hint="JPG, PNG or WebP up to 20 MB"
          icon="add_photo_alternate"
          onFile={choose}
        />
      )}
      {hasImage && (
        <div className="flex flex-wrap gap-gutter-xs">
          <button type="button" onClick={() => input.current?.click()} className={smallButton}>
            <Icon name="upload" className="text-label-md" />
            Replace image
          </button>
          <button type="button" onClick={adjust} className={smallButton}>
            <Icon name="crop" className="text-label-md" />
            Adjust crop
          </button>
          {pending && (
            <button type="button" onClick={() => onChange(null)} className={smallButton}>
              <Icon name="undo" className="text-label-md" />
              Undo change
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="font-body text-body-sm text-error">
          {error}
        </p>
      )}
      <CropDialog
        src={cropping?.src ?? null}
        initialCrop={cropping?.initialCrop ?? null}
        busy={busy}
        onCancel={close}
        onApply={(crop) => void apply(crop)}
      />
    </div>
  );
}
