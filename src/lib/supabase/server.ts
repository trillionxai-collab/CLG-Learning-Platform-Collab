import { createServerClient as createSsrClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { publicEnv } from "@/lib/env.public";
import type { Database } from "./types";

/**
 * Cookie-bound Supabase client for Server Components, Server Actions and
 * Route Handlers. Runs as the signed-in user (RLS applies).
 */
export async function createServerClient() {
  const cookieStore = await cookies();

  return createSsrClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Called from a Server Component, where cookies are read-only.
            // Safe to ignore as long as the session is refreshed elsewhere.
          }
        },
      },
    },
  );
}
