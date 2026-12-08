import { z } from "zod";

/**
 * Client-safe environment: NEXT_PUBLIC_* variables only. Safe to import from
 * client components. Server code that also needs secrets uses `env` from
 * `./env` (server-only).
 */

const required = z.string().min(1);
/** Optional; an empty string counts as not set. */
const optional = z
  .string()
  .optional()
  .transform((value) => value || undefined);

export const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: required,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: required,
  // Optional. When empty the sign-in card keeps the plain thumbnail.
  NEXT_PUBLIC_GUIDE_VIDEO_ID: optional,
  NEXT_PUBLIC_RAZORPAY_KEY_ID: required,
  // Optional. When empty the Turnstile widget is not rendered. The secret key
  // lives in the Supabase dashboard, not here.
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: optional,
  // Optional and not read anywhere yet.
  NEXT_PUBLIC_SITE_URL: optional,
});

export type PublicEnv = z.infer<typeof publicSchema>;

/** Validates a variable map; throws one error naming every missing variable. */
export function parseWith<T extends z.ZodType>(
  schema: T,
  source: Record<string, string | undefined>,
): z.infer<T> {
  const result = schema.safeParse(source);
  if (!result.success) {
    const names = [
      ...new Set(result.error.issues.map((issue) => String(issue.path[0]))),
    ];
    throw new Error(
      `Missing or invalid environment variables: ${names.join(", ")}. ` +
        "Copy .env.example to .env.local and fill them in.",
    );
  }
  return result.data;
}

export function parsePublicEnv(
  source: Record<string, string | undefined>,
): PublicEnv {
  return parseWith(publicSchema, source);
}

/**
 * NEXT_PUBLIC_* must be read as literal `process.env.NAME` so Next can inline
 * them into client bundles, so they are listed out rather than passing
 * process.env wholesale.
 */
export function readPublicEnv(): Record<string, string | undefined> {
  return {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_GUIDE_VIDEO_ID: process.env.NEXT_PUBLIC_GUIDE_VIDEO_ID,
    NEXT_PUBLIC_RAZORPAY_KEY_ID: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  };
}

let cached: PublicEnv | undefined;

/**
 * Validated public environment. Validation runs on first property access, not
 * at import, so unit tests and `next build` work without the variables set.
 */
export const publicEnv = new Proxy({} as PublicEnv, {
  get: (_target, key: string) => {
    cached ??= parsePublicEnv(readPublicEnv());
    return cached[key as keyof PublicEnv];
  },
});
