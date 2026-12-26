import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, createTestUser, deleteUsersByEmail, grantAccess, revokeAccess } from "../helpers/db";

/**
 * recordProgressFor against the local Supabase stack (service role). The
 * clock is passed in, so a 15-second step costs no waiting. Needs
 * `supabase start` and .env.local, like the e2e tests.
 */

process.loadEnvFile(".env.local");

const COURSE = "c0000000-0000-0000-0000-000000000001"; // vijaya-basics
const db = adminClient();

type Lesson = { id: string; position: number; duration_seconds: number };
let lessons: Lesson[];
const emails: string[] = [];
const userIds: string[] = [];

async function newLearner(access: boolean) {
  const user = await createTestUser();
  emails.push(user.email);
  userIds.push(user.id);
  if (access) await grantAccess(user.id);
  return { userId: user.id, hasAccess: access };
}

/** A fake clock that moves only when told to. */
function clock(start = Date.parse("2026-12-07T12:00:00Z")) {
  let t = start;
  return { tick: (seconds: number) => new Date((t += seconds * 1000)) };
}

async function progressRow(userId: string, lessonId: string) {
  const { data, error } = await db
    .from("lesson_progress")
    .select("*")
    .eq("user_id", userId)
    .eq("lesson_id", lessonId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function certificates(userId: string) {
  const { data, error } = await db.from("certificates").select("credential_id").eq("user_id", userId);
  if (error) throw error;
  return data;
}

beforeAll(async () => {
  const { data, error } = await db
    .from("lessons")
    .select("id, position, duration_seconds")
    .eq("course_id", COURSE)
    .eq("status", "published")
    .order("position");
  if (error) throw error;
  lessons = data;
  expect(lessons).toHaveLength(4);
});

afterAll(async () => {
  for (const id of userIds) await revokeAccess(id);
  await deleteUsersByEmail(emails);
});

/** Plays `lesson` from the start to `until`, reporting every 15 s. Returns the last result. */
async function playTo(
  record: typeof import("@/lib/progress-store").recordProgressFor,
  viewer: { userId: string; hasAccess: boolean },
  lesson: Lesson,
  until: number,
  c: ReturnType<typeof clock>,
) {
  await record(viewer, { lessonId: lesson.id, positionSeconds: 0 }, c.tick(0));
  for (let position = 15; position < until; position += 15) {
    await record(viewer, { lessonId: lesson.id, positionSeconds: position }, c.tick(15));
  }
  return record(viewer, { lessonId: lesson.id, positionSeconds: until }, c.tick(until % 15 || 15));
}

describe("recordProgressFor", () => {
  it("rejects a locked lesson and writes nothing", async () => {
    const { recordProgressFor } = await import("@/lib/progress-store");
    const viewer = await newLearner(false);
    await expect(
      recordProgressFor(viewer, { lessonId: lessons[1].id, positionSeconds: 0 }),
    ).rejects.toThrow(/not allowed/i);
    expect(await progressRow(viewer.userId, lessons[1].id)).toBeNull();
  });

  it("lets a learner without access play the free preview", async () => {
    const { recordProgressFor } = await import("@/lib/progress-store");
    const viewer = await newLearner(false);
    const c = clock();
    await recordProgressFor(viewer, { lessonId: lessons[0].id, positionSeconds: 0 }, c.tick(0));
    await recordProgressFor(viewer, { lessonId: lessons[0].id, positionSeconds: 15 }, c.tick(15));
    const row = await progressRow(viewer.userId, lessons[0].id);
    expect(row).toMatchObject({ watched_until: 15, last_position: 15, seconds_watched: 15, completed_at: null });
  });

  it("rejects bad input and unknown lessons", async () => {
    const { recordProgressFor } = await import("@/lib/progress-store");
    const viewer = await newLearner(true);
    for (const positionSeconds of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expect(
        recordProgressFor(viewer, { lessonId: lessons[0].id, positionSeconds }),
      ).rejects.toThrow(/invalid/i);
    }
    await expect(
      recordProgressFor(viewer, { lessonId: "not-a-uuid", positionSeconds: 0 }),
    ).rejects.toThrow(/invalid/i);
    await expect(
      recordProgressFor(viewer, { lessonId: "99999999-9999-9999-9999-999999999999", positionSeconds: 0 }),
    ).rejects.toThrow(/not found/i);
  });

  it("stopping 4 s short of the end does not complete; the next step does", async () => {
    const { recordProgressFor } = await import("@/lib/progress-store");
    const viewer = await newLearner(true);
    const lesson = lessons[0]; // 312 s
    const c = clock();
    const nearEnd = await playTo(recordProgressFor, viewer, lesson, lesson.duration_seconds - 4, c);
    expect(nearEnd.completed).toBe(false);
    const before = await progressRow(viewer.userId, lesson.id);
    expect(before).toMatchObject({ watched_until: lesson.duration_seconds - 4, completed_at: null });

    const finished = await recordProgressFor(
      viewer,
      { lessonId: lesson.id, positionSeconds: lesson.duration_seconds },
      c.tick(15),
    );
    expect(finished.completed).toBe(true);
    const after = await progressRow(viewer.userId, lesson.id);
    expect(after?.completed_at).not.toBeNull();
    // One lesson of four is not a certificate.
    expect(finished.certificateCredentialId).toBeUndefined();
    expect(await certificates(viewer.userId)).toHaveLength(0);

    // completed_at is set once.
    await recordProgressFor(viewer, { lessonId: lesson.id, positionSeconds: 10 }, c.tick(15));
    expect((await progressRow(viewer.userId, lesson.id))?.completed_at).toBe(after?.completed_at);
  });

  it("a single call jumping to the end does not complete the lesson", async () => {
    const { recordProgressFor } = await import("@/lib/progress-store");
    const viewer = await newLearner(true);
    const lesson = lessons[1];
    const c = clock();
    await recordProgressFor(viewer, { lessonId: lesson.id, positionSeconds: 0 }, c.tick(0));
    const result = await recordProgressFor(
      viewer,
      { lessonId: lesson.id, positionSeconds: lesson.duration_seconds },
      c.tick(15),
    );
    expect(result.completed).toBe(false);
    expect(await progressRow(viewer.userId, lesson.id)).toMatchObject({
      watched_until: 0,
      last_position: lesson.duration_seconds,
      completed_at: null,
    });
  });

  it("clamps a position past the end to the duration", async () => {
    const { recordProgressFor } = await import("@/lib/progress-store");
    const viewer = await newLearner(true);
    const lesson = lessons[0];
    const c = clock();
    await playTo(recordProgressFor, viewer, lesson, lesson.duration_seconds - 10, c);
    const result = await recordProgressFor(
      viewer,
      { lessonId: lesson.id, positionSeconds: lesson.duration_seconds + 500 },
      c.tick(30),
    );
    expect(result.completed).toBe(true);
    expect((await progressRow(viewer.userId, lesson.id))?.last_position).toBe(lesson.duration_seconds);
  });

  it("two reports at the same moment never lose progress", async () => {
    const { recordProgressFor } = await import("@/lib/progress-store");
    const viewer = await newLearner(true);
    const lesson = lessons[3]; // the longest
    const c = clock();
    const report = (positionSeconds: number, at: Date) =>
      recordProgressFor(viewer, { lessonId: lesson.id, positionSeconds }, at);

    // The very first report, from two tabs: neither finds a row.
    const start = c.tick(0);
    await Promise.all([report(3, start), report(0, start)]);
    expect((await progressRow(viewer.userId, lesson.id))?.watched_until).toBe(3);

    // Then the 15-second report and the leaving one, in either order.
    for (let step = 1; step <= 12; step += 1) {
      const at = c.tick(15);
      const ahead = 3 + step * 15;
      await Promise.all(step % 2 ? [report(ahead, at), report(ahead - 1, at)] : [report(ahead - 1, at), report(ahead, at)]);
      expect(await progressRow(viewer.userId, lesson.id)).toMatchObject({
        watched_until: ahead,
        // The same 15 seconds are not counted twice.
        seconds_watched: step * 15,
      });
    }
  });

  it("completing all 4 lessons issues exactly one certificate, and replaying issues no second", async () => {
    const { recordProgressFor } = await import("@/lib/progress-store");
    const viewer = await newLearner(true);
    const c = clock();
    const results = [];
    for (const lesson of lessons) {
      results.push(await playTo(recordProgressFor, viewer, lesson, lesson.duration_seconds, c));
      if (lesson !== lessons[3]) expect(await certificates(viewer.userId)).toHaveLength(0);
    }
    expect(results.map((r) => r.completed)).toEqual([true, true, true, true]);
    expect(results.slice(0, 3).every((r) => r.certificateCredentialId === undefined)).toBe(true);

    const issued = await certificates(viewer.userId);
    expect(issued).toHaveLength(1);
    expect(results[3].certificateCredentialId).toBe(issued[0].credential_id);
    expect(issued[0].credential_id).toMatch(/^CL-CERT-\d{4}-\d{6}$/);

    // Replaying the last lesson changes nothing.
    await playTo(recordProgressFor, viewer, lessons[3], lessons[3].duration_seconds, c);
    expect(await certificates(viewer.userId)).toHaveLength(1);
  });
});
