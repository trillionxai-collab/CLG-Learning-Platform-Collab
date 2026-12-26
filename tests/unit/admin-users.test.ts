import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The admin users reads and `clearUserPhone`: each asks `requireAdmin()`
 * before it builds a service-role client, and the list sends the database a
 * normalised phone, a clean access filter and the right page window.
 */

const NOT_ADMIN = new Error("NEXT_HTTP_ERROR_FALLBACK;404");
const requireAdmin = vi.fn<() => Promise<void>>();
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: () => requireAdmin() }));

const createAdminClient = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => createAdminClient() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const ID = "123e4567-e89b-42d3-a456-426614174000";

beforeEach(() => {
  requireAdmin.mockReset();
  createAdminClient.mockReset();
});

describe("when the caller is not an admin", () => {
  const calls: Array<[string, () => Promise<unknown>]> = [
    ["listUsers", async () => (await import("@/lib/admin-users")).listUsers({})],
    ["getUserDetail", async () => (await import("@/lib/admin-users")).getUserDetail(ID)],
    ["clearUserPhone", async () => (await import("@/app/admin/actions")).clearUserPhone(ID)],
  ];

  it.each(calls)("%s rejects before any query", async (_name, call) => {
    requireAdmin.mockRejectedValue(NOT_ADMIN);
    await expect(call()).rejects.toBe(NOT_ADMIN);
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});

describe("clearUserPhone", () => {
  it("refuses an id that is not a UUID without querying", async () => {
    requireAdmin.mockResolvedValue();
    const { clearUserPhone } = await import("@/app/admin/actions");
    await expect(clearUserPhone("x' or true --")).resolves.toEqual({ ok: false, error: "User not found." });
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("sets profiles.phone to null for that user only", async () => {
    requireAdmin.mockResolvedValue();
    const eq = vi.fn(() => ({ select: async () => ({ data: [{ id: ID }], error: null }) }));
    const update = vi.fn(() => ({ eq }));
    const from = vi.fn(() => ({ update }));
    createAdminClient.mockReturnValue({ from });
    const { clearUserPhone } = await import("@/app/admin/actions");

    await expect(clearUserPhone(ID)).resolves.toEqual({ ok: true });
    expect(from).toHaveBeenCalledWith("profiles");
    expect(update).toHaveBeenCalledWith({ phone: null });
    expect(eq).toHaveBeenCalledWith("id", ID);
  });

  it("reports a user that does not exist", async () => {
    requireAdmin.mockResolvedValue();
    const eq = () => ({ select: async () => ({ data: [], error: null }) });
    createAdminClient.mockReturnValue({ from: () => ({ update: () => ({ eq }) }) });
    const { clearUserPhone } = await import("@/app/admin/actions");
    await expect(clearUserPhone(ID)).resolves.toEqual({ ok: false, error: "User not found." });
  });
});

describe("listUsers", () => {
  const row = (total: number, over: { has_access?: boolean; joined_free?: boolean } = {}) => ({
    id: ID,
    full_name: "A",
    email: "a@x.test",
    phone: null,
    latest_course_title: null,
    latest_course_percent: null,
    has_access: false,
    has_duplicate: true,
    last_sign_in_at: null,
    total,
    joined_free: false,
    ...over,
  });

  it("normalises a typed mobile, defaults a bad filter and bad page, and maps rows", async () => {
    requireAdmin.mockResolvedValue();
    const rpc = vi.fn(async () => ({ data: [row(31)], error: null }));
    createAdminClient.mockReturnValue({ rpc });
    const { listUsers } = await import("@/lib/admin-users");

    const result = await listUsers({ q: " 90000 00002 ", access: "bogus" as never, page: -3 });
    expect(rpc).toHaveBeenCalledWith("admin_list_users", {
      p_q: "+919000000002",
      p_access: "all",
      p_lim: 25,
      p_off: 0,
    });
    expect(result.total).toBe(31);
    expect(result.rows[0]).toMatchObject({ id: ID, paidTwice: true, hasAccess: false });
  });

  it("marks early access only for a learner who joined free and has not paid", async () => {
    requireAdmin.mockResolvedValue();
    const rpc = vi.fn(async () => ({
      data: [row(3, { joined_free: true }), row(3, { joined_free: true, has_access: true }), row(3)],
      error: null,
    }));
    createAdminClient.mockReturnValue({ rpc });
    const { listUsers } = await import("@/lib/admin-users");

    const { rows } = await listUsers({});
    expect(rows.map((r) => r.earlyAccess)).toEqual([true, false, false]);
  });

  it("passes other text through and pages by 25", async () => {
    requireAdmin.mockResolvedValue();
    const rpc = vi.fn(async () => ({ data: [row(60)], error: null }));
    createAdminClient.mockReturnValue({ rpc });
    const { listUsers } = await import("@/lib/admin-users");

    await listUsers({ q: "100%_", access: "paid", page: 3 });
    expect(rpc).toHaveBeenCalledWith("admin_list_users", { p_q: "100%_", p_access: "paid", p_lim: 25, p_off: 50 });
  });

  it("caps a huge page so the offset fits an int", async () => {
    requireAdmin.mockResolvedValue();
    const rpc = vi.fn(async () => ({ data: [row(5)], error: null }));
    createAdminClient.mockReturnValue({ rpc });
    const { listUsers } = await import("@/lib/admin-users");

    await listUsers({ page: 9_999_999_999_999 });
    expect(rpc).toHaveBeenCalledWith("admin_list_users", expect.objectContaining({ p_off: 99_999 * 25 }));
  });

  it("past the last page returns no rows but the real total", async () => {
    requireAdmin.mockResolvedValue();
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({ data: [row(7)], error: null });
    createAdminClient.mockReturnValue({ rpc });
    const { listUsers } = await import("@/lib/admin-users");

    await expect(listUsers({ page: 9 })).resolves.toEqual({ rows: [], total: 7 });
    expect(rpc).toHaveBeenLastCalledWith("admin_list_users", expect.objectContaining({ p_off: 0 }));
  });
});

describe("getUserDetail", () => {
  it("treats an admin account as not found and reads nothing else", async () => {
    requireAdmin.mockResolvedValue();
    const data = { id: ID, role: "admin", email: "a@x.test", full_name: null, phone: null, created_at: "2026-12-01T00:00:00Z" };
    const from = vi.fn(() => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data, error: null }) }) }) }));
    const getUserById = vi.fn();
    createAdminClient.mockReturnValue({ from, auth: { admin: { getUserById } } });
    const { getUserDetail } = await import("@/lib/admin-users");

    await expect(getUserDetail(ID)).resolves.toBeNull();
    expect(from).toHaveBeenCalledTimes(1);
    expect(getUserById).not.toHaveBeenCalled();
  });

  const PROFILE = { id: ID, role: "learner", email: "a@x.test", full_name: "A", phone: null, created_at: "2026-12-01T00:00:00Z", joined_free: false };

  /** A database that answers each table's list query with these rows. */
  function detailDb(profile: object, tables: Record<string, unknown[]>) {
    requireAdmin.mockResolvedValue();
    const chain = (rows: unknown[]) => {
      const query = {
        select: () => query,
        eq: () => query,
        in: () => query,
        order: () => query,
        maybeSingle: async () => ({ data: profile, error: null }),
        then: (resolve: (value: unknown) => void) => resolve({ data: rows, error: null }),
      };
      return query;
    };
    createAdminClient.mockReturnValue({
      from: (table: string) => chain(tables[table] ?? []),
      auth: { admin: { getUserById: async () => ({ data: { user: null }, error: null }) } },
    });
  }

  it.each([
    { joined_free: true, paid: false, earlyAccess: true },
    { joined_free: true, paid: true, earlyAccess: false },
    { joined_free: false, paid: false, earlyAccess: false },
  ])("joined_free $joined_free, paid $paid: earlyAccess $earlyAccess", async ({ joined_free, paid, earlyAccess }) => {
    const purchase = { status: "paid", razorpay_payment_id: "pay_1", receipt_no: "CL-1", method: "upi", amount_paise: 19900, paid_at: "2026-12-02T00:00:00Z", created_at: "2026-12-02T00:00:00Z" };
    detailDb({ ...PROFILE, joined_free }, { purchases: paid ? [purchase] : [] });
    const { getUserDetail } = await import("@/lib/admin-users");

    await expect(getUserDetail(ID)).resolves.toMatchObject({ id: ID, earlyAccess });
  });

  it("lists every published lesson of a started course, in order, with percent and time", async () => {
    const course = (id: string, status = "published") => ({ id, title: `Course ${id}`, status });
    const report = (lesson: string, seconds: number, over: object = {}) => ({
      lesson_id: lesson,
      watched_until: seconds,
      seconds_watched: seconds,
      completed_at: null,
      updated_at: "2026-12-10T00:00:00Z",
      lessons: { course_id: "c1", status: "published", courses: course("c1") },
      ...over,
    });
    detailDb(PROFILE, {
      lesson_progress: [
        report("l3", 540, { updated_at: "2026-12-12T00:00:00Z" }),
        report("l1", 597, { seconds_watched: 900, completed_at: "2026-12-10T00:00:00Z" }),
        // Watched before the lesson, or its course, was unpublished.
        report("draft", 50, { lessons: { course_id: "c1", status: "draft", courses: course("c1") } }),
        report("gone", 7, { lessons: { course_id: "c2", status: "published", courses: course("c2", "draft") } }),
      ],
      // As the database may return them: not in course order.
      lessons: [
        { id: "l3", course_id: "c1", position: 5, title: "Third", duration_seconds: 600 },
        { id: "l1", course_id: "c1", position: 1, title: "First", duration_seconds: 600 },
        { id: "l2", course_id: "c1", position: 3, title: "Second", duration_seconds: 300 },
      ],
    });
    const { getUserDetail } = await import("@/lib/admin-users");

    const user = await getUserDetail(ID);
    expect(user?.courses).toEqual([
      {
        courseId: "c1",
        title: "Course c1",
        completed: 1,
        total: 3,
        percent: 33,
        secondsWatched: 1440,
        lessons: [
          { lessonId: "l1", number: 1, title: "First", durationSeconds: 600, percent: 100, secondsWatched: 900, completed: true, lastWatchedAt: "2026-12-10T00:00:00Z" },
          { lessonId: "l2", number: 2, title: "Second", durationSeconds: 300, percent: 0, secondsWatched: 0, completed: false, lastWatchedAt: null },
          { lessonId: "l3", number: 3, title: "Third", durationSeconds: 600, percent: 90, secondsWatched: 540, completed: false, lastWatchedAt: "2026-12-12T00:00:00Z" },
        ],
      },
    ]);
    // Everything ever watched, like "Learned" on the learner's own profile.
    expect(user?.secondsWatched).toBe(1497);
  });
});
