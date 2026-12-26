import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The "email changed" notice. Only the SMTP connection is faked. */

const sendMail = vi.fn();
const createTransport = vi.fn<(options: Record<string, unknown>) => { sendMail: typeof sendMail }>(() => ({ sendMail }));
vi.mock("nodemailer", () => ({ createTransport, default: { createTransport } }));

const logged = vi.spyOn(console, "error");

beforeEach(() => {
  sendMail.mockReset().mockResolvedValue({});
  createTransport.mockClear();
  logged.mockReset().mockImplementation(() => {});
  vi.stubEnv("SMTP_HOST", "smtp.test.local");
  vi.stubEnv("SMTP_PORT", "465");
  vi.stubEnv("SMTP_USER", "mailbox@test.local");
  vi.stubEnv("SMTP_PASSWORD", "mail-secret");
  vi.stubEnv("VERCEL_ENV", "");
});

afterEach(() => vi.unstubAllEnvs());

const { sendEmailChangedNotice } = await import("@/lib/mail");

describe("sendEmailChangedNotice", () => {
  it("tells the old address, in the same words as Supabase's own notice", async () => {
    await sendEmailChangedNotice("old@test.local");
    expect(sendMail).toHaveBeenCalledTimes(1);
    const mail = sendMail.mock.calls[0][0];
    expect(mail.to).toBe("old@test.local");
    expect(mail.from.address).toBe("noreply@cannalogic.in");
    expect(mail.subject).toBe("Your Cannalogic email address was changed");
    const template = readFileSync("supabase/templates/email_changed.html", "utf8").trim();
    expect(mail.html).toBe(template);
    expect(mail.text).toBe(template.replace(/<\/?p>/g, "").replace("\n", "\n\n"));
  });

  it("signs in over TLS and gives up after 10 seconds", async () => {
    await sendEmailChangedNotice("old@test.local");
    expect(createTransport.mock.calls[0][0]).toMatchObject({
      host: "smtp.test.local",
      port: 465,
      secure: true,
      auth: { user: "mailbox@test.local", pass: "mail-secret" },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 10_000,
    });
  });

  it("on another port, never sends the login unencrypted", async () => {
    vi.stubEnv("SMTP_PORT", "587");
    await sendEmailChangedNotice("old@test.local");
    expect(createTransport.mock.calls[0][0]).toMatchObject({ port: 587, secure: false, requireTLS: true });
  });

  it("needs no login (the local mail catcher)", async () => {
    vi.stubEnv("SMTP_USER", "");
    vi.stubEnv("SMTP_PASSWORD", "");
    vi.stubEnv("SMTP_PORT", "54325");
    await sendEmailChangedNotice("old@test.local");
    expect(createTransport.mock.calls[0][0]).toMatchObject({ auth: undefined, requireTLS: false });
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["", 0],
    ["preview", 0],
    ["production", 1],
  ])("sends nothing without a host (VERCEL_ENV '%s' logs %i times)", async (vercelEnv, times) => {
    vi.stubEnv("SMTP_HOST", "");
    vi.stubEnv("VERCEL_ENV", vercelEnv);
    await sendEmailChangedNotice("old@test.local");
    expect(createTransport).not.toHaveBeenCalled();
    expect(logged).toHaveBeenCalledTimes(times);
    if (times) expect(logged).toHaveBeenCalledWith("SMTP_HOST is not set: the old address was not told.");
  });

  it("never throws: a failed send is logged, without the address", async () => {
    sendMail.mockRejectedValue(Object.assign(new Error("550 old@test.local unknown"), { code: "EENVELOPE" }));
    await expect(sendEmailChangedNotice("old@test.local")).resolves.toBeUndefined();
    expect(logged).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logged.mock.calls)).toContain("EENVELOPE");
    expect(JSON.stringify(logged.mock.calls)).not.toContain("old@test.local");
  });
});
