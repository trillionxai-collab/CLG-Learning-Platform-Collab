import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { adminClient, uniquePhone } from "../helpers/db";

/**
 * WhatsApp codes against the local Supabase stack, with a local HTTP server
 * standing in for the client's n8n webhook. Needs `supabase start` and
 * .env.local, like the e2e tests.
 */

process.loadEnvFile(".env.local");
process.env.PHONE_CODE_SECRET = "unit-test-secret";

const {
  checkPasswordReset,
  checkPhoneCode,
  clearPhoneCode,
  hasPhoneCode,
  readEmailRecovery,
  readPhoneChange,
  sendPhoneCode,
  signEmailRecovery,
  signPasswordReset,
  signPhoneChange,
} = await import("@/lib/phone-codes");

const db = adminClient();

// The fake webhook: records each request and answers with `status`.
let server: Server;
let status = 200;
let received: { body: { phone?: string; otp?: string }; headers: IncomingHttpHeaders }[] = [];
const used: string[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      received.push({ body: JSON.parse(raw), headers: req.headers });
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end('{"message":"Workflow was started"}');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  process.env.WHATSAPP_OTP_WEBHOOK_URL = `http://127.0.0.1:${port}/webhook/sent-otp`;
});

afterAll(async () => {
  server.close();
  await db.from("phone_codes").delete().in("phone", used);
});

beforeEach(() => {
  status = 200;
  received = [];
  delete process.env.WHATSAPP_OTP_WEBHOOK_SECRET;
});

function newPhone(): string {
  const phone = uniquePhone().e164;
  used.push(phone);
  return phone;
}

/** Sends a code and returns it as the webhook received it. */
async function sendAndRead(phone: string): Promise<string> {
  expect(await sendPhoneCode(phone)).toBe("sent");
  const otp = received.at(-1)?.body.otp;
  if (!otp) throw new Error("the webhook got no code");
  return otp;
}

describe("sendPhoneCode", () => {
  it("posts the phone and a 4-digit code to the webhook", async () => {
    const phone = newPhone();
    const otp = await sendAndRead(phone);

    expect(received).toHaveLength(1);
    expect(received[0].body).toEqual({ phone, otp });
    expect(otp).toMatch(/^\d{4}$/);
    expect(received[0].headers["content-type"]).toBe("application/json");
    expect(received[0].headers.authorization).toBeUndefined();
  });

  it("stores only a hash of the code", async () => {
    const phone = newPhone();
    const otp = await sendAndRead(phone);
    const { data } = await db.from("phone_codes").select("code_hash").eq("phone", phone).single();
    expect(data?.code_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(data?.code_hash).not.toContain(otp);
  });

  it("sends the webhook secret as a bearer token when one is set", async () => {
    process.env.WHATSAPP_OTP_WEBHOOK_SECRET = "n8n-secret";
    await sendAndRead(newPhone());
    expect(received[0].headers.authorization).toBe("Bearer n8n-secret");
  });

  it("refuses a second code within 60 seconds without calling the webhook", async () => {
    const phone = newPhone();
    await sendAndRead(phone);
    expect(await sendPhoneCode(phone)).toBe("cooldown");
    expect(received).toHaveLength(1);
  });

  it("reports 'failed' when the webhook answers with an error", async () => {
    status = 500;
    expect(await sendPhoneCode(newPhone())).toBe("failed");
  });

  it("reports 'failed' when the webhook can't be reached", async () => {
    process.env.WHATSAPP_OTP_WEBHOOK_URL = process.env.WHATSAPP_OTP_WEBHOOK_URL!.replace(
      /:\d+\//,
      ":1/",
    );
    try {
      expect(await sendPhoneCode(newPhone())).toBe("failed");
    } finally {
      const { port } = server.address() as { port: number };
      process.env.WHATSAPP_OTP_WEBHOOK_URL = `http://127.0.0.1:${port}/webhook/sent-otp`;
    }
  });
});

describe("checkPhoneCode", () => {
  it("accepts the sent code once", async () => {
    const phone = newPhone();
    const otp = await sendAndRead(phone);

    expect(await checkPhoneCode(phone, otp)).toBe("ok");
    expect(await checkPhoneCode(phone, otp)).toBe("expired");
  });

  it("rejects a wrong code", async () => {
    const phone = newPhone();
    const otp = await sendAndRead(phone);
    const wrong = otp === "0000" ? "1111" : "0000";
    expect(await checkPhoneCode(phone, wrong)).toBe("wrong");
  });

  it("clearPhoneCode removes the phone's code", async () => {
    const phone = newPhone();
    const otp = await sendAndRead(phone);
    expect(await checkPhoneCode(phone, otp)).toBe("ok");
    await clearPhoneCode(phone);
    expect(await hasPhoneCode(phone)).toBe(false);
  });

  it("hasPhoneCode is true only once a code was made for the phone", async () => {
    const phone = newPhone();
    expect(await hasPhoneCode(phone)).toBe(false);
    await sendAndRead(phone);
    expect(await hasPhoneCode(phone)).toBe(true);
  });

  // Resend needs no CAPTCHA, so it only follows a send that was just checked.
  // A row left by an old sign-up or password reset must not count.
  it.each([
    [14, true],
    [16, false],
  ])("hasPhoneCode for a code sent %i minutes ago is %s", async (minutes, expected) => {
    const phone = newPhone();
    await sendAndRead(phone);
    const sentAt = new Date(Date.now() - minutes * 60_000).toISOString();
    const { error } = await db.from("phone_codes").update({ sent_at: sentAt }).eq("phone", phone);
    expect(error).toBeNull();
    expect(await hasPhoneCode(phone)).toBe(expected);
  });
});

describe("signPhoneChange and readPhoneChange", () => {
  const me = "11111111-aaaa-4aaa-8aaa-111111111111";
  const other = "99999999-9999-4999-8999-999999999999";

  it("reads back the phone only for the user it was signed for", () => {
    const value = signPhoneChange(me, "+919876543210");
    expect(readPhoneChange(me, value)).toBe("+919876543210");
    expect(readPhoneChange(other, value)).toBeNull();
  });

  it("rejects a swapped phone, a bad tag and a missing cookie", () => {
    const tag = signPhoneChange(me, "+919876543210").split(".")[1];
    expect(readPhoneChange(me, `+919876543211.${tag}`)).toBeNull();
    expect(readPhoneChange(me, "+919876543210.abc")).toBeNull();
    expect(readPhoneChange(me, "+919876543210")).toBeNull();
    expect(readPhoneChange(me, undefined)).toBeNull();
  });
});

describe("signEmailRecovery and readEmailRecovery", () => {
  const me = "11111111-aaaa-4aaa-8aaa-111111111111";
  const other = "99999999-9999-4999-8999-999999999999";
  const email = "a.b+c@x.co.in";

  it("reads back the address only for the user it was signed for", () => {
    const value = signEmailRecovery(me, email);
    expect(readEmailRecovery(me, value)).toBe(email);
    expect(readEmailRecovery(other, value)).toBeNull();
  });

  it("rejects an edited address or tag, a missing cookie and a mobile-change cookie", () => {
    const value = signEmailRecovery(me, email);
    const tag = value.slice(value.lastIndexOf(".") + 1);
    expect(readEmailRecovery(me, `evil@x.co.in.${tag}`)).toBeNull();
    expect(readEmailRecovery(me, `${email}.abc`)).toBeNull();
    expect(readEmailRecovery(me, email)).toBeNull();
    expect(readEmailRecovery(me, "")).toBeNull();
    expect(readEmailRecovery(me, undefined)).toBeNull();
    expect(readEmailRecovery(me, signPhoneChange(me, "+919876543210"))).toBeNull();
  });
});

describe("signPasswordReset and checkPasswordReset", () => {
  const me = "11111111-aaaa-4aaa-8aaa-111111111111";
  const other = "99999999-9999-4999-8999-999999999999";

  afterEach(() => vi.useRealTimers());

  it("allows only the user it was signed for", () => {
    const value = signPasswordReset(me);
    expect(checkPasswordReset(me, value)).toBe(true);
    expect(checkPasswordReset(other, value)).toBe(false);
  });

  it("stops allowing after 15 minutes", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const value = signPasswordReset(me);
    vi.advanceTimersByTime(14 * 60_000);
    expect(checkPasswordReset(me, value)).toBe(true);
    vi.advanceTimersByTime(2 * 60_000);
    expect(checkPasswordReset(me, value)).toBe(false);
  });

  it("rejects a later expiry written over the old one, junk and nothing", () => {
    const [expires, tag] = signPasswordReset(me).split(".");
    expect(checkPasswordReset(me, `${Number(expires) + 60_000}.${tag}`)).toBe(false);
    expect(checkPasswordReset(me, `${expires}.abc`)).toBe(false);
    expect(checkPasswordReset(me, expires)).toBe(false);
    expect(checkPasswordReset(me, "")).toBe(false);
    expect(checkPasswordReset(me, undefined)).toBe(false);
  });
});
