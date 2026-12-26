import { z } from "zod";
import { getUserAccess } from "@/lib/access";
import { ProgressRefused, recordProgressFor } from "@/lib/progress-store";

const report = z.object({ lessonId: z.string(), positionSeconds: z.number() });

/**
 * The last position report, sent with `navigator.sendBeacon` while the learner
 * is leaving the lesson (a closing page would cancel a server action). Same
 * rules as the `recordProgress` action: the learner comes from the session
 * (the proxy turns signed-out requests away), never from the body.
 */
export async function POST(request: Request) {
  const parsed = report.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response("Invalid progress report", { status: 400 });
  try {
    await recordProgressFor(await getUserAccess(), parsed.data);
  } catch (error) {
    if (error instanceof ProgressRefused) return new Response(error.message, { status: 400 });
    throw error;
  }
  return new Response(null, { status: 204 });
}
