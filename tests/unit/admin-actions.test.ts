import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Every admin content action asks `requireAdmin()` first. When it rejects
 * (a learner or a signed-out caller), the action rejects too and touches
 * neither the database nor Bunny.
 */

const NOT_ADMIN = new Error("NEXT_HTTP_ERROR_FALLBACK;404");
const requireAdmin = vi.fn<() => Promise<void>>();
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: () => requireAdmin() }));

const createAdminClient = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => createAdminClient() }));

const bunny = {
  createVideo: vi.fn(),
  deleteVideo: vi.fn(),
  getVideo: vi.fn(),
  signEmbedUrl: vi.fn(),
  signTusUpload: vi.fn(),
};
vi.mock("@/lib/bunny", () => bunny);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const ID = "123e4567-e89b-42d3-a456-426614174000";
const PATH = `standalone/${ID}.pdf`;

beforeEach(() => {
  requireAdmin.mockReset();
  createAdminClient.mockReset();
  Object.values(bunny).forEach((fn) => fn.mockReset());
});

describe("admin actions when the caller is not an admin", () => {
  const calls: Array<[string, () => Promise<unknown>]> = [
    [
      "saveCourse",
      async () =>
        (await import("@/app/admin/actions")).saveCourse({
          title: "x",
          description: "",
          topic: "t",
          status: "published",
        }),
    ],
    ["createLessonUpload", async () => (await import("@/app/admin/actions")).createLessonUpload({ courseId: ID, title: "x" })],
    [
      "saveLesson",
      async () =>
        (await import("@/app/admin/actions")).saveLesson({
          id: ID,
          title: "x",
          description: "",
          status: "published",
          isFreePreview: false,
        }),
    ],
    ["reorderLessons", async () => (await import("@/app/admin/actions")).reorderLessons({ courseId: ID, orderedIds: [ID] })],
    ["deleteLesson", async () => (await import("@/app/admin/actions")).deleteLesson(ID)],
    [
      "saveResource",
      async () =>
        (await import("@/app/admin/actions")).saveResource({
          title: "x",
          type: "pdf",
          description: "",
          courseId: ID,
          status: "published",
          filePath: PATH,
          fileName: "x.pdf",
          sizeBytes: 10,
        }),
    ],
    ["deleteResource", async () => (await import("@/app/admin/actions")).deleteResource(ID)],
    ["setPublished", async () => (await import("@/app/admin/actions")).setPublished({ kind: "course", id: ID, status: "published" })],
    ["lessonResources", async () => (await import("@/app/admin/actions")).lessonResources(ID)],
    ["setFreePreview", async () => (await import("@/app/admin/actions")).setFreePreview({ courseId: ID, lessonId: null })],
    ["lessonVideoInfo", async () => (await import("@/app/admin/actions")).lessonVideoInfo(ID)],
    ["startVideoReplacement", async () => (await import("@/app/admin/actions")).startVideoReplacement(ID)],
    ["finishVideoReplacement", async () => (await import("@/app/admin/actions")).finishVideoReplacement({ lessonId: ID, videoId: "v2" })],
    ["discardVideoUpload", async () => (await import("@/app/admin/actions")).discardVideoUpload("v2")],
    ["deleteCourse", async () => (await import("@/app/admin/actions")).deleteCourse(ID)],
    ["adminVideoUrl", async () => (await import("@/app/admin/actions")).adminVideoUrl(ID)],
  ];

  it.each(calls)("%s rejects before any query", async (_name, call) => {
    requireAdmin.mockRejectedValue(NOT_ADMIN);
    await expect(call()).rejects.toBe(NOT_ADMIN);
    expect(createAdminClient).not.toHaveBeenCalled();
    Object.values(bunny).forEach((fn) => expect(fn).not.toHaveBeenCalled());
  });
});

describe("saveResource", () => {
  const input = {
    title: "x",
    type: "pdf" as const,
    description: "",
    courseId: ID,
    status: "published" as const,
    filePath: PATH,
    fileName: "x.pdf",
    sizeBytes: 10,
  };

  it("refuses a size over 1 GB before touching storage", async () => {
    requireAdmin.mockResolvedValue();
    const { saveResource } = await import("@/app/admin/actions");
    await expect(saveResource({ ...input, sizeBytes: 1024 * 1024 * 1024 + 1 })).resolves.toEqual({
      ok: false,
      error: "File must be 1 GB or smaller",
    });
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("needs a course (standalone resources are not offered)", async () => {
    requireAdmin.mockResolvedValue();
    const { saveResource } = await import("@/app/admin/actions");
    const result = await saveResource({ ...input, courseId: null as unknown as string });
    expect(result.ok).toBe(false);
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("refuses a path that is not {folder}/{uuid}.{ext}", async () => {
    requireAdmin.mockResolvedValue();
    const { saveResource } = await import("@/app/admin/actions");
    const result = await saveResource({ ...input, filePath: "../avatars/someone.png" });
    expect(result.ok).toBe(false);
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("refuses a file that is not in the resources bucket", async () => {
    requireAdmin.mockResolvedValue();
    const list = vi.fn(async () => ({ data: [], error: null }));
    const from = vi.fn(() => ({ list }));
    createAdminClient.mockReturnValue({ storage: { from } });
    const { saveResource } = await import("@/app/admin/actions");

    await expect(saveResource(input)).resolves.toEqual({ ok: false, error: "The file was not uploaded. Choose it again." });
    expect(from).toHaveBeenCalledWith("resources");
    expect(list).toHaveBeenCalledWith("standalone", expect.objectContaining({ search: `${ID}.pdf` }));
  });

  it("deletes the replaced object from the resources bucket only", async () => {
    requireAdmin.mockResolvedValue();
    const oldPath = `standalone/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf`;
    const remove = vi.fn(async () => ({ data: [], error: null }));
    const bucket = {
      list: async () => ({ data: [{ name: `${ID}.pdf`, metadata: { size: 5 } }], error: null }),
      remove,
    };
    const from = vi.fn<(name: string) => typeof bucket>(() => bucket);
    const table = {
      select: () => table,
      eq: () => table,
      update: () => table,
      maybeSingle: async () => ({ data: { file_path: oldPath }, error: null }),
      then: (resolve: (v: unknown) => void) => resolve({ data: null, error: null }),
    };
    createAdminClient.mockReturnValue({ storage: { from }, from: () => table });
    const { saveResource } = await import("@/app/admin/actions");

    await expect(saveResource({ ...input, id: ID })).resolves.toEqual({ ok: true, id: ID });
    expect(remove).toHaveBeenCalledWith([oldPath]);
    expect(new Set(from.mock.calls.map((c) => c[0]))).toEqual(new Set(["resources"]));
  });
});

describe("saveResource cover cleanup", () => {
  const input = {
    id: ID,
    title: "x",
    type: "pdf" as const,
    description: "",
    courseId: ID,
    status: "published" as const,
    filePath: PATH,
    fileName: "x.pdf",
    sizeBytes: 10,
  };
  const oldCover = "standalone/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.png";
  const newCover = "standalone/cccccccc-cccc-4ccc-8ccc-cccccccccccc.png";

  function setup(existingCover: string | null) {
    requireAdmin.mockResolvedValue();
    const removed: Record<string, string[]> = {};
    const from = (name: string) => ({
      list: async () => ({ data: [{ name: `${ID}.pdf`, metadata: { size: 5 } }], error: null }),
      remove: async (paths: string[]) => {
        removed[name] = [...(removed[name] ?? []), ...paths];
        return { data: [], error: null };
      },
    });
    const table = {
      select: () => table,
      eq: () => table,
      update: () => table,
      maybeSingle: async () => ({ data: { file_path: PATH, cover_path: existingCover }, error: null }),
      then: (resolve: (v: unknown) => void) => resolve({ data: null, error: null }),
    };
    createAdminClient.mockReturnValue({ storage: { from }, from: () => table });
    return removed;
  }

  it("deletes the old cover from the thumbnails bucket when a new one replaces it", async () => {
    const removed = setup(oldCover);
    const { saveResource } = await import("@/app/admin/actions");
    await expect(saveResource({ ...input, cover: { path: newCover, sourcePath: null, crop: null } })).resolves.toEqual({
      ok: true,
      id: ID,
    });
    expect(removed).toEqual({ thumbnails: [oldCover] });
  });

  it("keeps the cover when none is given or the same one is sent again", async () => {
    const removed = setup(oldCover);
    const { saveResource } = await import("@/app/admin/actions");
    await saveResource(input);
    await saveResource({ ...input, cover: { path: oldCover, sourcePath: null, crop: null } });
    expect(removed).toEqual({});
  });
});

describe("deleteResource", () => {
  const FILE = `${ID}/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf`;
  const COVER = `${ID}/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.png`;

  function setup(row: { file_path: string; cover_path: string | null } | null, removeError?: string) {
    requireAdmin.mockResolvedValue();
    const events: string[] = [];
    const from = (bucket: string) => ({
      remove: async (paths: string[]) => {
        events.push(`remove ${bucket} ${paths.join(",")}`);
        return { data: [], error: removeError ? { message: removeError } : null };
      },
    });
    const table = {
      select: () => table,
      delete: () => {
        events.push("delete row");
        return table;
      },
      eq: () => table,
      maybeSingle: async () => ({ data: row, error: null }),
      then: (resolve: (v: unknown) => void) => resolve({ data: null, error: null }),
    };
    createAdminClient.mockReturnValue({ storage: { from }, from: () => table });
    return events;
  }

  it("refuses an id that is not a uuid before any query", async () => {
    requireAdmin.mockResolvedValue();
    const { deleteResource } = await import("@/app/admin/actions");
    await expect(deleteResource("nope")).resolves.toEqual({ ok: false, error: "Resource not found." });
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("says not found for an unknown resource", async () => {
    const events = setup(null);
    const { deleteResource } = await import("@/app/admin/actions");
    await expect(deleteResource(ID)).resolves.toEqual({ ok: false, error: "Resource not found." });
    expect(events).toEqual([]);
  });

  it("deletes the file, the cover, then the row", async () => {
    const events = setup({ file_path: FILE, cover_path: COVER });
    const { deleteResource } = await import("@/app/admin/actions");
    await expect(deleteResource(ID)).resolves.toEqual({ ok: true });
    expect(events).toEqual([`remove resources ${FILE}`, `remove thumbnails ${COVER}`, "delete row"]);
  });

  it("skips a missing cover and any path that fails the shape check", async () => {
    const events = setup({ file_path: "../escape.pdf", cover_path: null });
    const { deleteResource } = await import("@/app/admin/actions");
    await expect(deleteResource(ID)).resolves.toEqual({ ok: true });
    expect(events).toEqual(["delete row"]);
  });

  it("still deletes the row when a storage delete fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const events = setup({ file_path: FILE, cover_path: COVER }, "storage down");
    const { deleteResource } = await import("@/app/admin/actions");
    await expect(deleteResource(ID)).resolves.toEqual({ ok: true });
    expect(events).toContain("delete row");
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});

describe("image fields", () => {
  const P1 = `${ID}/11111111-1111-4111-8111-111111111111.webp`;
  const P2 = `${ID}/22222222-2222-4222-8222-222222222222.webp`;
  const P3 = `${ID}/33333333-3333-4333-8333-333333333333.webp`;
  const crop = { x: 0, y: 12.5, width: 100, height: 75 };

  it("saveCourse refuses a thumbnail path that is not {folder}/{uuid}.{ext}", async () => {
    requireAdmin.mockResolvedValue();
    const { saveCourse } = await import("@/app/admin/actions");
    const result = await saveCourse({
      title: "x",
      description: "",
      topic: "t",
      status: "draft",
      thumbnail: { path: "../x", sourcePath: null, crop: null },
    });
    expect(result).toEqual({ ok: false, error: "Invalid thumbnail." });
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("saveResource refuses a crop with no size", async () => {
    requireAdmin.mockResolvedValue();
    const { saveResource } = await import("@/app/admin/actions");
    const result = await saveResource({
      title: "x",
      type: "pdf",
      description: "",
      courseId: ID,
      status: "draft",
      filePath: PATH,
      fileName: "x.pdf",
      sizeBytes: 10,
      cover: { path: P1, sourcePath: P2, crop: { x: 0, y: 0, width: 0, height: 1 } },
    });
    expect(result).toEqual({ ok: false, error: "Invalid cover image." });
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  function lessonDb(removeError?: string, rpcError?: string) {
    const updates: Record<string, unknown>[] = [];
    const removed: Array<[string, string[]]> = [];
    const table = {
      select: () => table,
      eq: () => table,
      update: (fields: Record<string, unknown>) => {
        updates.push(fields);
        return table;
      },
      maybeSingle: async () => ({
        data: {
          status: "draft",
          bunny_video_id: "v1",
          is_free_preview: false,
          thumbnail_path: P1,
          thumbnail_source_path: P2,
        },
        error: null,
      }),
      then: (resolve: (v: unknown) => void) => resolve({ data: null, error: null }),
    };
    const storage = {
      from: (bucket: string) => ({
        remove: async (paths: string[]) => {
          removed.push([bucket, paths]);
          return { data: [], error: removeError ? { message: removeError } : null };
        },
      }),
    };
    const rpc = vi.fn(async () => ({ error: rpcError ? { message: rpcError } : null }));
    createAdminClient.mockReturnValue({ from: () => table, storage, rpc });
    return { updates, removed };
  }

  it("saveLesson stores the new output, source and crop and deletes the replaced output", async () => {
    requireAdmin.mockResolvedValue();
    const { updates, removed } = lessonDb();
    const { saveLesson } = await import("@/app/admin/actions");
    const result = await saveLesson({
      id: ID,
      title: "x",
      description: "",
      status: "draft",
      isFreePreview: false,
      thumbnail: { path: P3, sourcePath: P2, crop },
    });
    expect(result).toEqual({ ok: true });
    expect(updates[0]).toMatchObject({ thumbnail_path: P3, thumbnail_source_path: P2, thumbnail_crop: crop });
    expect(removed).toEqual([["thumbnails", [P1]]]);
  });

  it("saveLesson changes the free preview before the row, so a failure leaves the old image in place", async () => {
    requireAdmin.mockResolvedValue();
    const { updates, removed } = lessonDb(undefined, "rpc down");
    const { saveLesson } = await import("@/app/admin/actions");
    await expect(
      saveLesson({
        id: ID,
        title: "x",
        description: "",
        status: "draft",
        isFreePreview: true,
        thumbnail: { path: P3, sourcePath: P2, crop },
      }),
    ).rejects.toThrow(/free preview/);
    expect(updates).toEqual([]); // the row still points at the old image
    expect(removed).toEqual([]); // and the old image was not deleted
  });

  it("saveLesson without a status keeps the lesson's status and does not ask Bunny", async () => {
    requireAdmin.mockResolvedValue();
    const { updates } = lessonDb();
    const { saveLesson } = await import("@/app/admin/actions");
    expect(await saveLesson({ id: ID, title: "New title", description: "", isFreePreview: false })).toEqual({ ok: true });
    expect(updates[0]).toMatchObject({ title: "New title", status: "draft" });
    expect(updates[0]).not.toHaveProperty("duration_seconds");
    expect(bunny.getVideo).not.toHaveBeenCalled();
  });

  const LESSON = "323e4567-e89b-42d3-a456-426614174000";
  const NEW_COURSE = "423e4567-e89b-42d3-a456-426614174000";

  /** A lesson in course ID; every lookup finds a row, and `log` records the writes in order. */
  function moveDb(moveError?: string) {
    const log: string[] = [];
    const table = (name: string) => {
      const t = {
        select: () => t,
        eq: () => t,
        update: (fields: Record<string, unknown>) => {
          log.push(`update ${name} ${JSON.stringify(fields)}`);
          return t;
        },
        maybeSingle: async () => ({
          data: { id: NEW_COURSE, course_id: ID, status: "draft", bunny_video_id: "v1", is_free_preview: false },
          error: null,
        }),
        then: (resolve: (v: unknown) => void) => resolve({ data: null, error: null }),
      };
      return t;
    };
    const rpc = vi.fn(async (fn: string, args: unknown) => {
      log.push(`rpc ${fn} ${JSON.stringify(args)}`);
      return { error: fn === "move_lesson" && moveError ? { message: moveError } : null };
    });
    createAdminClient.mockReturnValue({ from: table, rpc });
    return log;
  }

  it("saveLesson with another courseId moves the video first, and never makes it the new course's free preview", async () => {
    requireAdmin.mockResolvedValue();
    const log = moveDb();
    const { saveLesson } = await import("@/app/admin/actions");
    const result = await saveLesson({ id: LESSON, title: "Moved", description: "", isFreePreview: true, courseId: NEW_COURSE });
    expect(result).toEqual({ ok: true });
    expect(log[0]).toBe(`rpc move_lesson ${JSON.stringify({ p_lesson_id: LESSON, p_course_id: NEW_COURSE })}`);
    expect(log.some((l) => l.includes("set_lesson_free_preview"))).toBe(false);
    expect(log[1]).toMatch(/^update lessons .*"title":"Moved"/);
  });

  it("saveLesson with the lesson's own courseId does not move it", async () => {
    requireAdmin.mockResolvedValue();
    const log = moveDb();
    const { saveLesson } = await import("@/app/admin/actions");
    expect(await saveLesson({ id: LESSON, title: "Same", description: "", isFreePreview: false, courseId: ID })).toEqual({ ok: true });
    expect(log.some((l) => l.includes("move_lesson"))).toBe(false);
  });

  it("saveLesson stops before saving the details when the move fails", async () => {
    requireAdmin.mockResolvedValue();
    const log = moveDb("db down");
    const { saveLesson } = await import("@/app/admin/actions");
    await expect(
      saveLesson({ id: LESSON, title: "x", description: "", isFreePreview: false, courseId: NEW_COURSE }),
    ).rejects.toThrow(/move the video/);
    expect(log.filter((l) => l.startsWith("update"))).toEqual([]);
  });

  it("saveLesson rejects a courseId that is not a uuid", async () => {
    requireAdmin.mockResolvedValue();
    const { saveLesson } = await import("@/app/admin/actions");
    const result = await saveLesson({ id: LESSON, title: "x", description: "", isFreePreview: false, courseId: "nope" });
    expect(result.ok).toBe(false);
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("saveLesson still succeeds when deleting the old image fails", async () => {
    requireAdmin.mockResolvedValue();
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    lessonDb("storage down");
    const { saveLesson } = await import("@/app/admin/actions");
    const result = await saveLesson({
      id: ID,
      title: "x",
      description: "",
      status: "draft",
      isFreePreview: false,
      thumbnail: { path: P3, sourcePath: P2, crop },
    });
    expect(result).toEqual({ ok: true });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it("saveResource writes allow_download", async () => {
    requireAdmin.mockResolvedValue();
    const inserted: Record<string, unknown>[] = [];
    const table = {
      insert: (fields: Record<string, unknown>) => {
        inserted.push(fields);
        return table;
      },
      select: () => table,
      single: async () => ({ data: { id: ID }, error: null }),
    };
    const storage = {
      from: () => ({ list: async () => ({ data: [{ name: `${ID}.pdf`, metadata: { size: 5 } }], error: null }) }),
    };
    createAdminClient.mockReturnValue({ from: () => table, storage });
    const { saveResource } = await import("@/app/admin/actions");
    const result = await saveResource({
      title: "x",
      type: "pdf",
      description: "",
      courseId: ID,
      status: "draft",
      filePath: PATH,
      fileName: "x.pdf",
      sizeBytes: 10,
      allowDownload: false,
    });
    expect(result).toEqual({ ok: true, id: ID });
    expect(inserted[0]).toMatchObject({ allow_download: false });
  });
});

describe("lessonResources", () => {
  it("answers an id that is not a uuid with nothing, without a query", async () => {
    requireAdmin.mockResolvedValue();
    const { lessonResources } = await import("@/app/admin/actions");
    expect(await lessonResources("not-a-uuid")).toEqual([]);
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("lists the lesson's resources by title", async () => {
    requireAdmin.mockResolvedValue();
    const order = vi.fn().mockResolvedValue({ data: [{ id: ID, title: "Guide", type: "pdf" }], error: null });
    const eq = vi.fn(() => ({ order }));
    const select = vi.fn(() => ({ eq }));
    createAdminClient.mockReturnValue({ from: vi.fn(() => ({ select })) });
    const { lessonResources } = await import("@/app/admin/actions");
    expect(await lessonResources(ID)).toEqual([{ id: ID, title: "Guide", type: "pdf" }]);
    expect(eq).toHaveBeenCalledWith("lesson_id", ID);
    expect(order).toHaveBeenCalledWith("title");
  });
});

describe("setFreePreview", () => {
  const OTHER = "223e4567-e89b-42d3-a456-426614174000";

  it("refuses a video of another course without touching the preview", async () => {
    requireAdmin.mockResolvedValue();
    const rpc = vi.fn();
    const maybeSingle = vi.fn().mockResolvedValue({ data: { course_id: OTHER }, error: null });
    const eq = vi.fn(() => ({ maybeSingle }));
    createAdminClient.mockReturnValue({ from: vi.fn(() => ({ select: vi.fn(() => ({ eq })) })), rpc });
    const { setFreePreview } = await import("@/app/admin/actions");
    expect(await setFreePreview({ courseId: ID, lessonId: ID })).toEqual({ ok: false, error: "That video is not in this course." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("sets the chosen video as the preview", async () => {
    requireAdmin.mockResolvedValue();
    const rpc = vi.fn().mockResolvedValue({ error: null });
    const maybeSingle = vi.fn().mockResolvedValue({ data: { course_id: ID }, error: null });
    createAdminClient.mockReturnValue({
      from: vi.fn(() => ({ select: vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle })) })) })),
      rpc,
    });
    const { setFreePreview } = await import("@/app/admin/actions");
    expect(await setFreePreview({ courseId: ID, lessonId: OTHER })).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("set_lesson_free_preview", { p_lesson_id: OTHER, p_enabled: true });
  });

  it("turning it off clears the course's current preview", async () => {
    requireAdmin.mockResolvedValue();
    const rpc = vi.fn().mockResolvedValue({ error: null });
    const select = vi.fn(() => ({
      eq: vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ data: [{ id: OTHER }], error: null }) })),
    }));
    createAdminClient.mockReturnValue({ from: vi.fn(() => ({ select })), rpc });
    const { setFreePreview } = await import("@/app/admin/actions");
    expect(await setFreePreview({ courseId: ID, lessonId: null })).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("set_lesson_free_preview", { p_lesson_id: OTHER, p_enabled: false });
  });
});

describe("replacing a lesson's video", () => {
  function videoDb(lesson: { bunny_video_id: string; status: string } | null, usedBy: string[] = []) {
    const updates: Record<string, unknown>[] = [];
    const table = {
      select: () => table,
      eq: () => table,
      limit: async () => ({ data: usedBy.map((id) => ({ id })), error: null }),
      update: (fields: Record<string, unknown>) => {
        updates.push(fields);
        return table;
      },
      maybeSingle: async () => ({ data: lesson, error: null }),
      then: (resolve: (v: unknown) => void) => resolve({ data: null, error: null }),
    };
    createAdminClient.mockReturnValue({ from: () => table });
    return { updates };
  }

  it("finishVideoReplacement points the lesson at the new video, unpublishes it and deletes the old video", async () => {
    requireAdmin.mockResolvedValue();
    bunny.getVideo.mockResolvedValue({ encodeProgress: 0, length: 0 });
    bunny.deleteVideo.mockResolvedValue(undefined);
    const { updates } = videoDb({ bunny_video_id: "v1", status: "published" });
    const { finishVideoReplacement } = await import("@/app/admin/actions");
    expect(await finishVideoReplacement({ lessonId: ID, videoId: "v2" })).toEqual({ ok: true, unpublished: true });
    expect(updates[0]).toEqual({ bunny_video_id: "v2", duration_seconds: 0, status: "draft" });
    expect(bunny.getVideo).toHaveBeenCalledWith("v2");
    expect(bunny.deleteVideo).toHaveBeenCalledWith("v1");
  });

  it("finishVideoReplacement refuses a video Bunny does not know", async () => {
    requireAdmin.mockResolvedValue();
    bunny.getVideo.mockRejectedValue(new Error("Bunny getVideo failed: HTTP 404"));
    const { updates } = videoDb({ bunny_video_id: "v1", status: "draft" });
    const { finishVideoReplacement } = await import("@/app/admin/actions");
    expect(await finishVideoReplacement({ lessonId: ID, videoId: "v2" })).toEqual({
      ok: false,
      error: "Could not find the uploaded video on Bunny. Try again.",
    });
    expect(updates).toEqual([]);
    expect(bunny.deleteVideo).not.toHaveBeenCalled();
  });

  it("discardVideoUpload never deletes a video a lesson uses", async () => {
    requireAdmin.mockResolvedValue();
    videoDb(null, [ID]);
    const { discardVideoUpload } = await import("@/app/admin/actions");
    expect(await discardVideoUpload("v1")).toEqual({ ok: true });
    expect(bunny.deleteVideo).not.toHaveBeenCalled();
  });

  it("discardVideoUpload deletes an upload no lesson uses", async () => {
    requireAdmin.mockResolvedValue();
    bunny.deleteVideo.mockResolvedValue(undefined);
    videoDb(null, []);
    const { discardVideoUpload } = await import("@/app/admin/actions");
    expect(await discardVideoUpload("v9")).toEqual({ ok: true });
    expect(bunny.deleteVideo).toHaveBeenCalledWith("v9");
  });
});

describe("adminVideoUrl", () => {
  it("signs the lesson's video, drafts too", async () => {
    requireAdmin.mockResolvedValue();
    bunny.signEmbedUrl.mockReturnValue("https://player.example/embed/v1?token=t");
    const table = { select: () => table, eq: () => table, maybeSingle: async () => ({ data: { bunny_video_id: "v1" }, error: null }) };
    createAdminClient.mockReturnValue({ from: () => table });
    const { adminVideoUrl } = await import("@/app/admin/actions");
    expect(await adminVideoUrl(ID)).toEqual({ ok: true, url: "https://player.example/embed/v1?token=t" });
    expect(bunny.signEmbedUrl).toHaveBeenCalledWith("v1");
  });

  it("refuses an id that is not a uuid before any query", async () => {
    requireAdmin.mockResolvedValue();
    const { adminVideoUrl } = await import("@/app/admin/actions");
    expect(await adminVideoUrl("nope")).toEqual({ ok: false, error: "Video not found." });
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});

describe("deleteCourse", () => {
  const THUMB = `${ID}/11111111-1111-4111-8111-111111111111.webp`;
  const COVER = `${ID}/22222222-2222-4222-8222-222222222222.webp`;
  const FILE = `${ID}/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf`;
  const draftCourse = {
    status: "draft",
    thumbnail_path: THUMB,
    thumbnail_source_path: null,
    lessons: [
      { bunny_video_id: "v1", thumbnail_path: null, thumbnail_source_path: null },
      { bunny_video_id: "v2", thumbnail_path: THUMB, thumbnail_source_path: null },
    ],
    resources: [{ file_path: FILE, cover_path: COVER, cover_source_path: null }],
  };

  function setup(course: object | null) {
    requireAdmin.mockResolvedValue();
    const events: string[] = [];
    const from = (name: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        delete: () => {
          events.push(`delete ${name}`);
          return query;
        },
        maybeSingle: async () => ({ data: course, error: null }),
        then: (resolve: (v: unknown) => void) => resolve({ error: null }),
      };
      return query;
    };
    const storage = {
      from: (bucket: string) => ({
        remove: async (paths: string[]) => {
          events.push(`remove ${bucket} ${paths.join(",")}`);
          return { data: [], error: null };
        },
      }),
    };
    createAdminClient.mockReturnValue({ from, storage });
    bunny.deleteVideo.mockImplementation(async (id: string) => {
      events.push(`bunny ${id}`);
    });
    return events;
  }

  it("refuses a published course without deleting anything", async () => {
    const events = setup({ ...draftCourse, status: "published" });
    const { deleteCourse } = await import("@/app/admin/actions");
    expect(await deleteCourse(ID)).toEqual({ ok: false, error: "Unpublish the course before deleting it." });
    expect(events).toEqual([]);
  });

  it("deletes the Bunny videos, then the course, then its files", async () => {
    const events = setup(draftCourse);
    const { deleteCourse } = await import("@/app/admin/actions");
    expect(await deleteCourse(ID)).toEqual({ ok: true });
    expect(events).toEqual([
      "bunny v1",
      "bunny v2",
      "delete courses",
      `remove thumbnails ${THUMB},${COVER}`,
      `remove resources ${FILE}`,
    ]);
  });

  it("keeps the course when a Bunny delete fails", async () => {
    const events = setup(draftCourse);
    bunny.deleteVideo.mockImplementation(async (id: string) => {
      if (id === "v2") throw new Error("Bunny down");
    });
    const { deleteCourse } = await import("@/app/admin/actions");
    expect(await deleteCourse(ID)).toEqual({
      ok: false,
      error: "Could not delete every video from Bunny, so the course was kept. Try again.",
    });
    expect(events).not.toContain("delete courses");
  });

  it("says not found for an unknown course", async () => {
    const events = setup(null);
    const { deleteCourse } = await import("@/app/admin/actions");
    expect(await deleteCourse(ID)).toEqual({ ok: false, error: "Course not found." });
    expect(events).toEqual([]);
  });
});
