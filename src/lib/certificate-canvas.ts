import type { CertificateDetails } from "@/lib/library";
import { formatDate, formatDuration, lessonsLabel } from "@/lib/format";

/** A4 lying down, in points: the size `drawCertificate` draws at. */
export const PAGE = { width: 842, height: 595 };

const COLORS = {
  paper: "#ffffff",
  frame: "#126845",
  inside: "#f8f8f8",
  text: "#0f0f0f",
  quiet: "#606060",
  line: "#e5e5e5",
  tag: "#dcfce7",
  tagText: "#14532d",
};
const CENTER = PAGE.width / 2;
/** Text stays this far from the page's edges, well inside the frame. */
const SIDE = 64;

/**
 * Draws the certificate, the same words as the certificate page. The browser
 * lays out the text, so names in Indian scripts come out right. Load the fonts
 * first (`certificateFile` does).
 */
export function drawCertificate(
  ctx: CanvasRenderingContext2D,
  details: CertificateDetails,
  { logo, fontFamily }: { logo: HTMLImageElement; fontFamily: string },
): void {
  /** One line of text on the baseline `y`. A line that is too wide gets smaller letters. */
  function text(
    value: string,
    x: number,
    y: number,
    {
      size,
      weight = 400,
      color = COLORS.text,
      align = "center",
      maxWidth = PAGE.width - 2 * SIDE,
    }: { size: number; weight?: number; color?: string; align?: CanvasTextAlign; maxWidth?: number },
  ) {
    // Letters don't shrink exactly in step with the font size, so measure again each time.
    let width = Infinity;
    for (let px = size; width > maxWidth && px > 1; px *= Math.min(0.99, maxWidth / width)) {
      ctx.font = `${weight} ${px}px ${fontFamily}`;
      width = ctx.measureText(value).width;
    }
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(value, x, y);
  }

  // Letter widths as designed, not rounded to the screen's dots.
  ctx.textRendering = "geometricPrecision";

  ctx.fillStyle = COLORS.paper;
  ctx.fillRect(0, 0, PAGE.width, PAGE.height);
  ctx.beginPath();
  ctx.roundRect(24, 24, PAGE.width - 48, PAGE.height - 48, 12);
  ctx.fillStyle = COLORS.inside;
  ctx.fill();
  ctx.strokeStyle = COLORS.frame;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const logoWidth = 210;
  const logoHeight = (logoWidth * logo.naturalHeight) / logo.naturalWidth;
  ctx.drawImage(logo, CENTER - logoWidth / 2, 62, logoWidth, logoHeight);
  text("Cannalogic Wellness Academy", CENTER, 134, { size: 14, weight: 500 });

  text("CERTIFICATE OF COMPLETION", CENTER, 184, { size: 14, weight: 500, color: COLORS.frame });
  text("This certifies that", CENTER, 215, { size: 13, color: COLORS.quiet });
  text(details.name, CENTER, 260, { size: 36, weight: 700 });
  text("has successfully completed all lessons in", CENTER, 303, { size: 13, color: COLORS.quiet });
  text(details.courseTitle, CENTER, 340, { size: 24, weight: 700 });
  text(
    `${lessonsLabel(details.lessonCount)} • ${formatDuration(details.durationSeconds)} guided learning`,
    CENTER,
    366,
    { size: 12, color: COLORS.quiet },
  );

  const bottom = 458;
  ctx.fillStyle = COLORS.line;
  ctx.fillRect(SIDE, bottom, PAGE.width - 2 * SIDE, 1);
  const third = (PAGE.width - 2 * SIDE) / 3;
  text("Issued on", SIDE, bottom + 34, { size: 11, color: COLORS.quiet, align: "left" });
  text(formatDate(details.issuedAt), SIDE, bottom + 52, { size: 13, weight: 500, align: "left", maxWidth: third });
  text("Credential ID", CENTER, bottom + 34, { size: 11, color: COLORS.quiet });
  text(details.credentialId, CENTER, bottom + 52, { size: 13, weight: 500, maxWidth: third });

  const tag = { width: 66, height: 22, y: bottom + 31 };
  const tagX = PAGE.width - SIDE - tag.width;
  ctx.beginPath();
  ctx.roundRect(tagX, tag.y, tag.width, tag.height, tag.height / 2);
  ctx.fillStyle = COLORS.tag;
  ctx.fill();
  text("Verified", tagX + tag.width / 2, tag.y + 15, { size: 11.5, weight: 500, color: COLORS.tagText });
}
