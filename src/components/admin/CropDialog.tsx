"use client";

import { useState } from "react";
import Cropper from "react-easy-crop";
import { primaryButton, secondaryButton } from "@/components/admin/Field";
import { Modal } from "@/components/ui/Modal";
import { ASPECT, type Crop } from "@/lib/image-crop";

const MAX_ZOOM = 3;

function CropBody({
  src,
  initialCrop,
  busy,
  onCancel,
  onApply,
}: {
  src: string;
  initialCrop: Crop | null;
  busy: boolean;
  onCancel: () => void;
  onApply: (crop: Crop) => void;
}) {
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Crop | null>(null);

  return (
    <>
      <div className="relative h-72 w-full overflow-hidden rounded-md bg-on-surface">
        <Cropper
          image={src}
          crop={position}
          zoom={zoom}
          minZoom={1}
          maxZoom={MAX_ZOOM}
          aspect={ASPECT}
          objectFit="contain"
          restrictPosition
          initialCroppedAreaPercentages={initialCrop ?? undefined}
          mediaProps={{ crossOrigin: "anonymous" }}
          onCropChange={setPosition}
          onZoomChange={setZoom}
          onCropComplete={(croppedArea) => setArea(croppedArea)}
        />
      </div>
      <label className="flex items-center gap-gutter-sm font-label text-label-lg text-on-surface">
        Zoom
        <input
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.01}
          value={zoom}
          onChange={(event) => setZoom(Number(event.target.value))}
          className="flex-1 accent-primary"
        />
      </label>
      <p className="font-body text-body-sm text-on-surface-variant">Drag to move the image. Learners see what is inside the frame.</p>
      <div className="flex justify-end gap-gutter-sm">
        <button type="button" onClick={onCancel} disabled={busy} className={secondaryButton}>
          Cancel
        </button>
        <button type="button" onClick={() => area && onApply(area)} disabled={!area || busy} className={primaryButton}>
          {busy ? "Preparing…" : "Use this image"}
        </button>
      </div>
    </>
  );
}

/**
 * The 16:9 crop window. It starts with the image filling the frame, or at
 * `initialCrop` (percent of the source) when re-cropping. `onApply` receives
 * the crop in percent of the source.
 */
export function CropDialog({
  src,
  initialCrop,
  busy,
  onCancel,
  onApply,
}: {
  /** The image to crop; null closes the dialog. */
  src: string | null;
  initialCrop: Crop | null;
  busy: boolean;
  onCancel: () => void;
  onApply: (crop: Crop) => void;
}) {
  return (
    <Modal open={src !== null} title="Crop image" onClose={() => !busy && onCancel()}>
      {src && <CropBody src={src} initialCrop={initialCrop} busy={busy} onCancel={onCancel} onApply={onApply} />}
    </Modal>
  );
}
