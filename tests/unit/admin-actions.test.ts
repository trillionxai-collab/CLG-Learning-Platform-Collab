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
    ["setPublished", async () => (await import("@/app/admin/actions")).setPublished({ kind: "course", id: ID, status: "published" })],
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
