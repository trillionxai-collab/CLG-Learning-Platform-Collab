import { beforeEach, describe, expect, it, vi } from "vitest";

/** `withCodeSignIn` opens a short window for one account and always closes it. */

const steps: string[] = [];
let openError: unknown;
const until: unknown[] = [];

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      update: (values: { code_sign_in_until: string | null }) => ({
        eq: async (column: string, id: string) => {
          expect([table, column, id]).toEqual(["profiles", "id", "user-1"]);
          until.push(values.code_sign_in_until);
          steps.push(values.code_sign_in_until ? "open" : "close");
          return { error: values.code_sign_in_until ? openError : null };
        },
      }),
    }),
  }),
}));

const { withCodeSignIn } = await import("@/lib/code-sign-in");

beforeEach(() => {
  steps.length = 0;
  until.length = 0;
  openError = null;
});

describe("withCodeSignIn", () => {
  it("allows a code sign-in for one minute, only around the call", async () => {
    const before = Date.now();
    const result = await withCodeSignIn("user-1", async () => {
      steps.push("run");
      return "signed in";
    });
    expect(result).toBe("signed in");
    expect(steps).toEqual(["open", "run", "close"]);
    const ms = new Date(until[0] as string).getTime() - before;
    expect(ms).toBeGreaterThanOrEqual(60_000);
    expect(ms).toBeLessThan(65_000);
  });

  it("closes the window when the call throws", async () => {
    await expect(withCodeSignIn("user-1", async () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    expect(steps).toEqual(["open", "close"]);
  });

  it("does not run the call when the window can't be opened", async () => {
    openError = { message: "down" };
    const run = vi.fn();
    await expect(withCodeSignIn("user-1", run)).rejects.toThrow("down");
    expect(run).not.toHaveBeenCalled();
  });
});
