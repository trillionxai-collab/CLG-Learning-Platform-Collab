/**
 * Browser-only canvas work for cropped images: load an image, cut the 16:9
 * output and shrink the original. Encodes WebP, or JPEG where the browser
 * cannot encode WebP (Safari returns PNG for an unsupported type).
 */
import { OUTPUT, SOURCE_MAX_EDGE, drawRect, type Crop } from "@/lib/image-crop";

/**
 * Loads an image for drawing on a canvas. `crossOrigin` keeps the canvas
 * readable for images from the Storage CDN (a tainted canvas cannot export).
 */
export async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = src;
  await img.decode();
  return img;
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

async function encode(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  const webp = await toBlob(canvas, "image/webp", quality);
  if (webp?.type === "image/webp") return webp;
  const jpeg = await toBlob(canvas, "image/jpeg", quality);
  if (!jpeg) throw new Error("Could not encode the image");
  return jpeg;
}

/** A canvas of the given size, white first so transparent images do not turn black as JPEG. */
function canvasOf(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = "high";
  return [canvas, ctx];
}

/** The 1280×720 image learners see: `crop` of `img`. */
export async function renderCrop(img: HTMLImageElement, crop: Crop): Promise<Blob> {
  const [canvas, ctx] = canvasOf(OUTPUT.width, OUTPUT.height);
  const { dx, dy, dw, dh } = drawRect(crop, OUTPUT);
  ctx.drawImage(img, dx, dy, dw, dh);
  return encode(canvas, 0.85);
}

/** The original, at most 2560 px on its longest side, kept for re-cropping. */
export async function shrinkSource(img: HTMLImageElement): Promise<Blob> {
  const scale = Math.min(1, SOURCE_MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.round(img.naturalWidth * scale);
  const height = Math.round(img.naturalHeight * scale);
  const [canvas, ctx] = canvasOf(width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return encode(canvas, 0.9);
}
