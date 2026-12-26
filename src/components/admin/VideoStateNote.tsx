import { Icon } from "@/components/ui/Icon";
import { videoStateNote, type VideoState } from "@/lib/content-utils";

const ICONS: Record<VideoState["state"], string> = {
  ready: "check",
  processing: "hourglass_top",
  failed: "error",
  missing: "upload_file",
  unknown: "help",
  checking: "hourglass_top",
};

/** "Processing 45%", "No video file yet"... under an admin video's title; nothing once it is ready. */
export function VideoStateNote({ durationSeconds, video }: { durationSeconds: number; video: VideoState | null }) {
  const note = videoStateNote(durationSeconds, video);
  if (!note || !video) return null;
  const tone =
    video.state === "failed"
      ? "bg-error-container text-on-error-container"
      : "bg-surface-container-high text-on-surface";
  return (
    <span
      className={`mt-gutter-xs inline-flex items-center gap-1 rounded-full px-gutter-sm py-0.5 font-label text-label-sm ${tone}`}
    >
      <Icon name={ICONS[video.state]} className="text-label-md" />
      {note}
    </span>
  );
}
