import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerClient } from "@/lib/supabase/server";

export type Viewer = {
  userId: string;
  fullName: string;
  email: string;
  /** True once the email was proved with a code (`profiles.email_verified_at`). */
  emailVerified: boolean;
  /** E.164 (`+91XXXXXXXXXX`), or null when the learner has none (admins, or cleared by an admin). */
  phone: string | null;
  role: "learner" | "admin";
  hasAccess: boolean;
  /** 1-hour signed URL, or null when there is no (valid) avatar. */
  avatarUrl: string | null;
};

const AVATAR_URL_SECONDS = 60 * 60;

/**
 * The signed-in user, once per request. The proxy has already routed
 * signed-out users to /auth.
 *
 * - A failed profile or access lookup throws, so the error boundary shows a
 *   retry. It must not redirect to /auth: the proxy sends signed-in users
 *   from /auth straight back, which would loop.
 * - A missing profile row (deleted account, token still valid) goes through
 *   /auth/signout, which clears the session cookies and then lands on /auth.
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
      .select("full_name, email, email_verified_at, phone, role, avatar_path")
      .eq("id", userId)
      .maybeSingle(),
    supabase.rpc("has_platform_access"),
  ]);
  if (profile.error) throw new Error(`Could not load profile: ${profile.error.message}`);
  if (access.error) throw new Error(`Could not check access: ${access.error.message}`);
  if (!profile.data) redirect("/auth/signout");

  const { full_name, email, email_verified_at, phone, role, avatar_path } = profile.data;
  return {
    userId,
    fullName: full_name ?? "",
    email,
    emailVerified: email_verified_at != null,
    phone,
    role: role === "admin" ? "admin" : "learner",
    hasAccess: access.data === true,
    avatarUrl: await signAvatar(userId, avatar_path),
  };
});

/**
 * Whether a learner may play a lesson: it must be published, and the learner
 * needs platform access unless it is the course's free preview.
 */
export function canWatchLesson(
  viewer: { hasAccess: boolean },
  lesson: { status: string; is_free_preview: boolean },
): boolean {
  return lesson.status === "published" && (viewer.hasAccess || lesson.is_free_preview);
}

/**
 * Identity and access for server actions that must not trust the client:
 * the user id comes from the verified session claims and access from the
 * `has_platform_access()` database function. Lighter than `getViewer` (no
 * profile or avatar lookups). Throws when signed out or on a lookup error.
 */
export async function getUserAccess(): Promise<{ userId: string; hasAccess: boolean }> {
  const supabase = await createServerClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) throw new Error("Not signed in");
  const access = await supabase.rpc("has_platform_access");
  if (access.error) throw new Error(`Could not check access: ${access.error.message}`);
  return { userId, hasAccess: access.data === true };
}

const AVATAR_FILE = /^[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/;

/**
 * True only for `{userId}/{name}.{jpg|jpeg|png|webp}` with a plain file name:
 * no `..`, extra slashes, `%` or backslashes. Learners can write any string
 * to `profiles.avatar_path`, and the service role signs it, so this is the
 * check that keeps them inside their own folder.
 */
export function isOwnAvatarPath(userId: string, path: string | null | undefined): path is string {
  if (!path || !path.startsWith(`${userId}/`)) return false;
  return AVATAR_FILE.test(path.slice(userId.length + 1));
}

async function signAvatar(userId: string, path: string | null): Promise<string | null> {
  if (!isOwnAvatarPath(userId, path)) return null;
  const { data } = await createAdminClient()
    .storage.from("avatars")
    .createSignedUrl(path, AVATAR_URL_SECONDS);
  return data?.signedUrl ?? null;
}
