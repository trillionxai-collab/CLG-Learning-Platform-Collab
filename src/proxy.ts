import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { DEMO_COOKIE, demoOn } from "@/lib/demo";
import { publicEnv } from "@/lib/env.public";

/**
 * Route guard. Refreshes the Supabase session and routes on the JWT claims
 * (`user_role`, `signup_complete`, added by the custom access token hook)
 * with no database query.
 *
 * Routing only: every admin page, admin data function and admin action calls
 * `requireAdmin()` (lib/admin-auth.ts), which checks `is_admin()` in the
 * database again. The layout does that too, but a layout is not re-rendered on
 * client-side navigation, so it cannot be the only gate. A role change made
 * in SQL reaches the token at the next refresh (within the JWT expiry, 1 hour
 * by default).
 */

const LEGAL_PATHS = ["/terms", "/privacy", "/refund"];

function under(path: string, prefix: string) {
  return path === prefix || path.startsWith(`${prefix}/`);
}

export async function proxy(request: NextRequest) {
  // The affiliate demo has its own sign-in and only sample data: no Supabase.
  const demoPath = request.nextUrl.pathname;
  if (demoOn() && (under(demoPath, "/partner") || under(demoPath, "/demo"))) {
    return under(demoPath, "/partner") && !request.cookies.has(DEMO_COOKIE)
      ? NextResponse.redirect(new URL("/demo", request.url))
      : NextResponse.next();
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
          Object.entries(headers).forEach(([key, value]) =>
            response.headers.set(key, value),
          );
        },
      },
    },
  );

  // Verifies the token (and refreshes it through the cookies above if it
  // has expired). Must run before anything else reads the session.
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;

  const path = request.nextUrl.pathname;
  const isAuthPath = under(path, "/auth");
  const isLegal = LEGAL_PATHS.some((p) => under(path, p));

  // Redirects keep any refreshed session cookies and cache headers.
  const redirectTo = (target: string) => {
    const redirect = NextResponse.redirect(new URL(target, request.url));
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    response.headers.forEach((value, key) => {
      if (/^(cache-control|expires|pragma)$/i.test(key)) redirect.headers.set(key, value);
    });
    return redirect;
  };

  if (!claims) {
    return isAuthPath || isLegal ? response : redirectTo("/auth");
  }

  const isAdmin = claims.user_role === "admin";

  // Signed in without a finished sign-up: only an unfinished account from the
  // old two-code sign-up. The /auth pages stay open so they can sign up again
  // or reset a password.
  if (claims.signup_complete !== true) {
    return isAuthPath || isLegal ? response : redirectTo("/auth");
  }

  // Signed in and complete: the sign-in and sign-up page is done.
  // (/auth/forgot stays open: the reset flow signs the user in before the
  // new password is set.)
  if (path === "/auth") {
    return redirectTo(isAdmin ? "/admin" : "/");
  }

  // An admin account is not a learner: no learner pages for it.
  if (isAdmin && !under(path, "/admin") && !isAuthPath && !isLegal) {
    return redirectTo("/admin");
  }

  if (under(path, "/admin") && !isAdmin) {
    return redirectTo("/");
  }

  return response;
}

export const config = {
  matcher: [
    // Everything except static files, images and the payment webhook (which
    // authenticates by signature, not session).
    "/((?!_next/static|_next/image|favicon.ico|api/webhooks|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
