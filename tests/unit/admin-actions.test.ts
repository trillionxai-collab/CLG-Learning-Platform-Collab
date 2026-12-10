import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Every admin content action asks `requireAdmin()` first. When it rejects
 * (a learner or a signed-out caller), the action rejects too and touches
 * neither the database nor Cloudinary.
 */

const NOT_ADMIN = new Error("NEXT_HTTP_ERROR_FALLBACK;404");
const requireAdmin = vi.fn<() => Promise<void>>();
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: () => requireAdmin() }));

const createAdminClient = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => createAdminClient() }));

const cloudinary = {
  newLessonPublicId: vi.fn(),
  signVideoUpload: vi.fn(),
  getVideo: vi.fn(),
  deleteVideo: vi.fn(),
};
vi.mock("@/lib/cloudinary", () => cloudinary);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const ID = "123e4567-e89b-42d3-a456-426614174000";
const PATH = `standalone/${ID}.pdf`;

beforeEach(() => {
  requireAdmin.mockReset();
  createAdminClient.mockReset();
  Object.values(cloudinary).forEach((fn) => fn.mockReset());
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
    ["resignLessonUpload", async () => (await import("@/app/admin/actions")).resignLessonUpload(ID)],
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
  ];

  it.each(calls)("%s rejects before any query", async (_name, call) => {
    requireAdmin.mockRejectedValue(NOT_ADMIN);
    await expect(call()).rejects.toBe(NOT_ADMIN);
    expect(createAdminClient).not.toHaveBeenCalled();
    Object.values(cloudinary).forEach((fn) => expect(fn).not.toHaveBeenCalled());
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
    await expect(saveResource({ ...input, coverPath: newCover })).resolves.toEqual({ ok: true, id: ID });
    expect(removed).toEqual({ thumbnails: [oldCover] });
  });

  it("keeps the cover when none is given or the same one is sent again", async () => {
    const removed = setup(oldCover);
    const { saveResource } = await import("@/app/admin/actions");
    await saveResource(input);
    await saveResource({ ...input, coverPath: oldCover });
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
