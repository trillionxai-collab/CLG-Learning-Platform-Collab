/**
 * Reads auth emails from the local mail catcher (Mailpit, started by
 * `supabase start`; URL from `supabase status`).
 */
const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

type MessageSummary = { ID: string; Created: string };

async function search(email: string): Promise<MessageSummary[]> {
  const query = encodeURIComponent(`to:"${email}"`);
  const res = await fetch(`${MAILPIT_URL}/api/v1/search?query=${query}`);
  if (!res.ok) throw new Error(`Mailpit search failed: ${res.status}`);
  const body = (await res.json()) as { messages: MessageSummary[] };
  return body.messages; // newest first
}

/** Number of emails sent to `email`. */
export async function countMail(email: string): Promise<number> {
  return (await search(email)).length;
}

/** Deletes every email sent to `email`. */
export async function clearMail(email: string): Promise<void> {
  const ids = (await search(email)).map((m) => m.ID);
  if (ids.length === 0) return;
  await fetch(`${MAILPIT_URL}/api/v1/messages`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ IDs: ids }),
  });
}

/**
 * Waits for an email to `email` and returns the 6-digit code in it. Pass the
 * count from `countMail` taken before the send to wait for a newer email.
 */
export async function waitForCode(
  email: string,
  previousCount = 0,
  timeoutMs = 10_000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const messages = await search(email);
    if (messages.length > previousCount) {
      const res = await fetch(`${MAILPIT_URL}/api/v1/message/${messages[0].ID}`);
      const { Text } = (await res.json()) as { Text: string };
      const code = /\b(\d{6})\b/.exec(Text)?.[1];
      if (code) return code;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No code emailed to ${email} within ${timeoutMs} ms`);
}

/** Waits for an email to `email` with exactly this subject and returns its text and HTML. */
export async function waitForMail(email: string, subject: string, timeoutMs = 10_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const { ID } of await search(email)) {
      const res = await fetch(`${MAILPIT_URL}/api/v1/message/${ID}`);
      const message = (await res.json()) as { Subject: string; Text: string; HTML: string };
      if (message.Subject === subject) return `${message.Text}\n${message.HTML}`;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No "${subject}" email to ${email} within ${timeoutMs} ms`);
}
