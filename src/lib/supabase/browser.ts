import { createBrowserClient as createSsrBrowserClient } from "@supabase/ssr";
import { publicEnv } from "@/lib/env.public";
import type { Database } from "./types";

/** Supabase client for client components. Uses only the public anon key. */
export function createBrowserClient() {
  return createSsrBrowserClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}
