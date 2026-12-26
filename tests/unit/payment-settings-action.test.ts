import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The admin's payment switch: only an admin, only a whole amount from ₹1 to
 * ₹1,00,000, and only with the Razorpay keys in place when turning it on.
 */

const NOT_ADMIN = new Error("NEXT_HTTP_ERROR_FALLBACK;404");
const requireAdmin = vi.fn<() => Promise<void>>();
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: () => requireAdmin() }));

type Result = { data: { id: boolean }[] | null; error: { message: string } | null };
const saved = vi.fn<(table: string, row: Record<string, unknown>) => Result>();
const createAdminClient = vi.fn(() => ({
  from: (table: string) => ({
    update: (row: Record<string, unknown>) => ({ eq: () => ({ select: async () => saved(table, row) }) }),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => createAdminClient() }));

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));

const AMOUNT_ERROR = "Enter a whole amount from ₹1 to ₹1,00,000.";
const KEYS_ERROR = "Add the Razorpay keys before turning payments on.";
const KEYS = ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET"];

const save = async (input: { enabled: boolean; feeRupees: number }) =>
  (await import("@/app/admin/actions")).savePaymentSettings(input);

beforeEach(() => {
  requireAdmin.mockReset().mockResolvedValue();
  createAdminClient.mockClear();
  revalidatePath.mockReset();
  saved.mockReset().mockReturnValue({ data: [{ id: true }], error: null });
  for (const key of KEYS) vi.stubEnv(key, "rzp_live_x");
});
afterEach(() => vi.unstubAllEnvs());

describe("savePaymentSettings", () => {
  it("rejects before any query when the caller is not an admin", async () => {
    requireAdmin.mockRejectedValue(NOT_ADMIN);
    await expect(save({ enabled: false, feeRupees: 199 })).rejects.toBe(NOT_ADMIN);
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it.each([0, -5, 199.5, Number.NaN, 100_001, "199" as unknown as number])("refuses the amount %s", async (feeRupees) => {
    await expect(save({ enabled: true, feeRupees })).resolves.toEqual({ ok: false, error: AMOUNT_ERROR });
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("refuses a switch value that is not true or false", async () => {
    await expect(save({ enabled: "yes" as unknown as boolean, feeRupees: 199 })).resolves.toMatchObject({ ok: false });
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it.each(KEYS)("does not turn payments on without %s", async (key) => {
    vi.stubEnv(key, "");
    await expect(save({ enabled: true, feeRupees: 199 })).resolves.toEqual({ ok: false, error: KEYS_ERROR });
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it.each([1, 299, 100_000])("turns payments on at ₹%s and refreshes every page", async (feeRupees) => {
    await expect(save({ enabled: true, feeRupees })).resolves.toEqual({ ok: true });
    expect(saved).toHaveBeenCalledWith("payment_settings", { enabled: true, fee_paise: feeRupees * 100 });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("turns payments off without the keys, and keeps the amount", async () => {
    for (const key of KEYS) vi.stubEnv(key, "");
    await expect(save({ enabled: false, feeRupees: 299 })).resolves.toEqual({ ok: true });
    expect(saved).toHaveBeenCalledWith("payment_settings", { enabled: false, fee_paise: 29900 });
  });

  it("throws, and says nothing was saved, when the database fails or has no settings row", async () => {
    saved.mockReturnValueOnce({ data: null, error: { message: "boom" } });
    await expect(save({ enabled: false, feeRupees: 199 })).rejects.toThrow(/boom/);
    saved.mockReturnValueOnce({ data: [], error: null });
    await expect(save({ enabled: false, feeRupees: 199 })).rejects.toThrow(/settings/);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("razorpayKeys", () => {
  const keys = async () => (await import("@/lib/payments")).razorpayKeys();

  it("says whether the keys are missing, for testing, or live", async () => {
    expect(await keys()).toBe("live");
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_abc");
    expect(await keys()).toBe("test");
    vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "");
    expect(await keys()).toBe("missing");
  });
});
