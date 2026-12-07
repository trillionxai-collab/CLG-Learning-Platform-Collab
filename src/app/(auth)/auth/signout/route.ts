import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@/lib/supabase/server";

/**
 * Landing point for `getViewer` when a valid session has no profile row
 * (deleted account). Server Components can't clear cookies, so the sign-out
 * happens here, then the user lands on /auth.
 *
 * It only signs out when the profile really is missing, so a forged link
 * can't log anyone out; otherwise it sends them back to Discover.
 */
export async function GET(request: NextRequest) {
  const supabase = await createServerClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;

  if (userId) {
    const { data: profile, error } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", userId)
      .maybeSingle();
    // A failed lookup is not proof the profile is gone.
    if (error || profile) return NextResponse.redirect(new URL("/", request.url));
    await supabase.auth.signOut({ scope: "local" });
  }
  return NextResponse.redirect(new URL("/auth", request.url));
}
