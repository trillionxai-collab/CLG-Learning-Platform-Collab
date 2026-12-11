import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { DRAFT_MAX_AGE_MS, deleteDraft, draftKey, loadDraft, saveDraft, type Draft } from "@/lib/drafts";

type Fields = { title: string };
const draft = (savedAt: number): Draft<Fields> => ({
  savedAt,
  baseUpdatedAt: "2026-12-11T10:00:00Z",
  fields: { title: "Edited" },
  image: null,
});

describe("drafts", () => {
  it("keys a draft by user, form and record", () => {
    expect(draftKey("u1", "lesson-new", "c1")).toBe("draft:u1:lesson-new:c1");
  });

  it("loads what was saved", async () => {
    const key = draftKey("u1", "course", "a");
    await saveDraft(key, draft(1000));
    const loaded = await loadDraft<Fields>(key, 2000);
    expect(loaded?.fields).toEqual({ title: "Edited" });
    expect(loaded?.baseUpdatedAt).toBe("2026-12-11T10:00:00Z");
  });

  it("drops a draft older than 7 days, for good", async () => {
    const key = draftKey("u1", "course", "b");
    await saveDraft(key, draft(1000));
    expect(await loadDraft<Fields>(key, 1000 + DRAFT_MAX_AGE_MS + 1)).toBeNull();
    expect(await loadDraft<Fields>(key, 1000)).toBeNull();
  });

  it("deletes a draft", async () => {
    const key = draftKey("u1", "resource", "c");
    await saveDraft(key, draft(1000));
    await deleteDraft(key);
    expect(await loadDraft<Fields>(key, 1000)).toBeNull();
  });
});
