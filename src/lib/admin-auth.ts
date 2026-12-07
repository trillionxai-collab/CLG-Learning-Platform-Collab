import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";

/**
 * The admin gate: asks the database (`is_admin()`), not the JWT, whose role
 * claim can be up to an hour old. Signed out or not an admin: 404, as if the
 * section did not exist. A failed check throws (fail closed).
 *
 * Call it at the top of every admin page, every function that reads with the
 * service role, and every admin server action. A layout check alone is not
 * enough: a layout renders concurrently with its page and is not re-rendered
 * on client-side navigation. Runs once per request.
 */
export const requireAdmin = cache(async (): Promise<void> => {
  const supabase = await createServerClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims.sub) notFound();

  const { data: isAdmin, error } = await supabase.rpc("is_admin");
  if (error) throw new Error(`Could not check admin access: ${error.message}`);
  if (isAdmin !== true) notFound();
});
