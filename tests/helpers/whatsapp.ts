/**
 * Reads WhatsApp codes from the local webhook mock (tests/e2e/whatsapp-mock.mjs).
 */
export const WHATSAPP_MOCK_PORT = 4012;
const MOCK_URL = `http://127.0.0.1:${WHATSAPP_MOCK_PORT}`;

async function lookup(phone: string): Promise<{ otp?: string; count?: number }> {
  const res = await fetch(`${MOCK_URL}/codes/${encodeURIComponent(phone)}`);
  return (await res.json()) as { otp?: string; count?: number };
}

/** Number of WhatsApp codes sent to `phone` (E.164). */
export async function countWhatsApp(phone: string): Promise<number> {
  return (await lookup(phone)).count ?? 0;
}

/**
 * Waits for a WhatsApp code to `phone` (E.164) and returns it. Pass the count
 * from `countWhatsApp` taken before the send to wait for a newer code.
 */
export async function waitForWhatsAppCode(
  phone: string,
  previousCount = 0,
  timeoutMs = 10_000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const { otp, count = 0 } = await lookup(phone);
    if (otp && count > previousCount) return otp;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No WhatsApp code sent to ${phone} within ${timeoutMs} ms`);
}
