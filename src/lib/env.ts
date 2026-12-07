import { z } from "zod";

const required = z.string().min(1);

const schema = z.object({
  // Supabase
  NEXT_PUBLIC_SUPABASE_URL: required,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: required,
  SUPABASE_SERVICE_ROLE_KEY: required,
  // Bunny Stream
  BUNNY_LIBRARY_ID: required,
  BUNNY_API_KEY: required, // library API key
  BUNNY_TOKEN_KEY: required, // token authentication key
  NEXT_PUBLIC_GUIDE_VIDEO_ID: required,
  // Razorpay
  RAZORPAY_KEY_ID: required,
  NEXT_PUBLIC_RAZORPAY_KEY_ID: required,
  RAZORPAY_KEY_SECRET: required,
  RAZORPAY_WEBHOOK_SECRET: required,
  // Turnstile: optional. When empty the widget is not rendered. The secret key
  // lives in the Supabase dashboard, not here.
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().optional(),
  // Site
  NEXT_PUBLIC_SITE_URL: required,
});

export type Env = z.infer<typeof schema>;

/** Validates a variable map; throws one error naming every missing variable. */
export function parseEnv(source: Record<string, string | undefined>): Env {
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

let cached: Env | undefined;

function load(): Env {
  // NEXT_PUBLIC_* must be read as literal `process.env.NAME` so Next can
  // inline them into client bundles, so we list them out rather than passing
  // process.env wholesale.
  cached ??= parseEnv({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    BUNNY_LIBRARY_ID: process.env.BUNNY_LIBRARY_ID,
    BUNNY_API_KEY: process.env.BUNNY_API_KEY,
    BUNNY_TOKEN_KEY: process.env.BUNNY_TOKEN_KEY,
    NEXT_PUBLIC_GUIDE_VIDEO_ID: process.env.NEXT_PUBLIC_GUIDE_VIDEO_ID,
    RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID,
    NEXT_PUBLIC_RAZORPAY_KEY_ID: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
    RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET,
    RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  });
  return cached;
}

/**
 * Validated environment. Validation runs on first property access, not at
 * import, so unit tests and `next build` work without the variables set;
 * a missing variable throws a clear error the first time it is used.
 */
export const env = new Proxy({} as Env, {
  get: (_target, key: string) => load()[key as keyof Env],
});
