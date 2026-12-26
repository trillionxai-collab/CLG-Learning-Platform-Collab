import { Suspense, use, type ReactNode } from "react";
import type { VideoState } from "@/lib/content-utils";

type Render = (video: VideoState | null) => ReactNode;

function Resolved({ video, children }: { video: Promise<VideoState>; children: Render }) {
  return children(use(video));
}

/**
 * Shows a part of an admin row that depends on Bunny's answer. The row itself
 * does not wait: until the answer is there, the part shows as `checking`.
 */
export function WithVideoState({ video, children }: { video: Promise<VideoState> | null; children: Render }) {
  if (!video) return children(null);
  return (
    <Suspense fallback={children({ state: "checking" })}>
      <Resolved video={video}>{children}</Resolved>
    </Suspense>
  );
}
