import { beforeEach, describe, expect, it, vi } from "vitest";

/** POST /api/progress: the report a browser sends while the learner is leaving the lesson. */

const viewer = { userId: "user-from-session", hasAccess: true };
vi.mock("@/lib/access", () => ({ getUserAccess: async () => viewer }));

class ProgressRefused extends Error {}
const recordProgressFor = vi.fn();
vi.mock("@/lib/progress-store", () => ({ ProgressRefused, recordProgressFor }));

const LESSON = "123e4567-e89b-42d3-a456-426614174000";
const post = async (body: string) =>
  (await import("@/app/api/progress/route")).POST(new Request("http://localhost/api/progress", { method: "POST", body }));

beforeEach(() => {
  recordProgressFor.mockReset().mockResolvedValue({ completed: false });
});

describe("POST /api/progress", () => {
  it("saves the position for the signed-in learner and answers 204", async () => {
    const response = await post(JSON.stringify({ lessonId: LESSON, positionSeconds: 9, userId: "someone-else", hasAccess: false }));
    expect(response.status).toBe(204);
    expect(recordProgressFor).toHaveBeenCalledExactlyOnceWith(viewer, { lessonId: LESSON, positionSeconds: 9 });
  });

  it.each(["", "not json", "null", "[]", '{"lessonId":5,"positionSeconds":9}', `{"lessonId":"${LESSON}"}`, `{"lessonId":"${LESSON}","positionSeconds":"9"}`])(
    "answers 400 to %j and saves nothing",
    async (body) => {
      expect((await post(body)).status).toBe(400);
      expect(recordProgressFor).not.toHaveBeenCalled();
    },
  );

  it("answers 400 when the lesson is not allowed", async () => {
    recordProgressFor.mockRejectedValue(new ProgressRefused("Not allowed"));
    expect((await post(JSON.stringify({ lessonId: LESSON, positionSeconds: 9 }))).status).toBe(400);
  });

  it("does not hide a database failure as bad input", async () => {
    recordProgressFor.mockRejectedValue(new Error("Could not save progress: boom"));
    await expect(post(JSON.stringify({ lessonId: LESSON, positionSeconds: 9 }))).rejects.toThrow(/boom/);
  });
});
