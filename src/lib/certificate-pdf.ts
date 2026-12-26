import { drawCertificate, PAGE } from "@/lib/certificate-canvas";
import type { CertificateDetails } from "@/lib/library";

/** Dots per point: about 215 per inch, sharp on paper and still a small file. */
const SCALE = 3;

async function loadLogo(): Promise<HTMLImageElement> {
  const logo = new Image();
  logo.src = "/logo-horizontal.svg";
  await logo.decode();
  return logo;
}

/**
 * Drawing on a canvas does not wait for fonts, so the page's fonts are loaded
 * for these words first. Each on its own: the spare font (Arial) is missing on
 * most phones, and that must not stop the others.
 */
async function loadFonts(words: string): Promise<string> {
  const fontFamily = getComputedStyle(document.body).fontFamily;
  const fonts = fontFamily.split(",").flatMap((family) => [400, 500, 700].map((weight) => `${weight} 16px ${family}`));
  await Promise.allSettled(fonts.map((font) => document.fonts.load(font, words)));
  return fontFamily;
}

/** The certificate as a one-page A4 PDF, made in the browser. Nothing is stored on a server. */
export async function certificateFile(details: CertificateDetails): Promise<File> {
  const [{ jsPDF }, logo, fontFamily] = await Promise.all([
    import("jspdf"),
    loadLogo(),
    loadFonts(`Certificate ${details.name} ${details.courseTitle}`),
  ]);

  const canvas = document.createElement("canvas");
  canvas.width = PAGE.width * SCALE;
  canvas.height = PAGE.height * SCALE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot draw the certificate");
  ctx.scale(SCALE, SCALE);
  drawCertificate(ctx, details, { logo, fontFamily });

  const picture = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.95));
  if (!picture) throw new Error("This browser cannot save the certificate");

  const pdf = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  pdf.setProperties({ title: `Certificate of Completion: ${details.courseTitle}`, author: "Cannalogic" });
  pdf.addImage(
    new Uint8Array(await picture.arrayBuffer()),
    "JPEG",
    0,
    0,
    pdf.internal.pageSize.getWidth(),
    pdf.internal.pageSize.getHeight(),
  );
  return new File([pdf.output("blob")], `Cannalogic-certificate-${details.credentialId}.pdf`, {
    type: "application/pdf",
  });
}
