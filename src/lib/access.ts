import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerClient } from "@/lib/supabase/server";

export type Viewer = {
  userId: string;
  fullName: string;
  email: string;
  role: "learner" | "admin";
  hasAccess: boolean;
  /** 1-hour signed URL, or null when there is no (valid) avatar. */
  avatarUrl: string | null;
};

const AVATAR_URL_SECONDS = 60 * 60;

/**
 * The signed-in user, once per request. The proxy has already routed
 * signed-out users to /auth; this fails closed if the session or profile is
 * missing anyway.
 *
 * `hasAccess` comes from the `has_platform_access()` database function, not
 * from the JWT, so a purchase shows up immediately.
 */
export const getViewer = cache(async (): Promise<Viewer> => {
  const supabase = await createServerClient();

  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/auth");

  const [profile, access] = await Promise.all([
    supabase
      .from("profiles")
      .select("full_name, email, role, avatar_path")
      .eq("id", userId)
      .single(),
    supabase.rpc("has_platform_access"),
  ]);
  if (profile.error || !profile.data || access.error) redirect("/auth");

  const { full_name, email, role, avatar_path } = profile.data;
  return {
    userId,
    fullName: full_name ?? "",
    email,
    role: role === "admin" ? "admin" : "learner",
    hasAccess: access.data === true,
    avatarUrl: await signAvatar(userId, avatar_path),
  };
});

/**
 * Learners can write any string to `profiles.avatar_path`, so only sign a
 * path inside their own folder.
 */
async function signAvatar(userId: string, path: string | null): Promise<string | null> {
  if (!path || !path.startsWith(`${userId}/`)) return null;
  const { data } = await createAdminClient()
    .storage.from("avatars")
    .createSignedUrl(path, AVATAR_URL_SECONDS);
  return data?.signedUrl ?? null;
}
