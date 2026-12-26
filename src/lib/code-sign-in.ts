import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

const WINDOW_MS = 60_000;

/**
 * Lets a code or one-time token open this account while `run` signs in. The
 * token hook (`custom_access_token_hook`) refuses that for an email that was
 * never proven, because Supabase would mail such a code to anyone who asks.
 * Call it only after the user has proved who they are in another way (a
 * WhatsApp code, or their own session). Throws if the window can't be opened;
 * if it can't be closed it runs out by itself.
 */
export async function withCodeSignIn<T>(userId: string, run: () => Promise<T>): Promise<T> {
  const set = (until: string | null) =>
    createAdminClient().from("profiles").update({ code_sign_in_until: until }).eq("id", userId);

  const opened = await set(new Date(Date.now() + WINDOW_MS).toISOString());
  if (opened.error) throw new Error(`Could not allow the code sign-in: ${opened.error.message}`);
  try {
    return await run();
  } finally {
    const closed = await set(null);
    if (closed.error) console.error("Could not close the code sign-in window", closed.error);
  }
}
