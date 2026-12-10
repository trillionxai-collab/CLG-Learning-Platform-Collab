/**
 * Client-safe environment: NEXT_PUBLIC_* variables only. Safe to import from
 * client components. Server code that also needs secrets uses `env` from
 * `./env` (server-only).
 *
 * Each variable is checked when it is read, not all at once, so a service
 * that is not connected yet (Razorpay, Cloudinary) only breaks the code that uses it.
 */

type Readers = Record<string, () => string | undefined>;

type Values<R extends Readers, O extends keyof R> = {
  [K in keyof R]: K extends O ? string | undefined : string;
};

/**
 * Builds an object whose properties read and check one variable each, on
 * access. `optional` lists the variables where an empty string means not set;
 * any other empty or missing variable throws an error naming it.
 */
export function createEnv<R extends Readers, O extends keyof R = never>(
  readers: R,
  optional: readonly O[] = [],
): Values<R, O> {
  return new Proxy({} as Values<R, O>, {
    get: (_target, key) => {
      if (typeof key !== "string" || !(key in readers)) return undefined;
      const value = readers[key]();
      if (optional.includes(key as O)) return value || undefined;
      if (!value) {
        throw new Error(
          `Missing environment variable ${key}. Copy .env.example to .env.local and fill it in.`,
        );
      }
      return value;
    },
  });
}

/**
 * NEXT_PUBLIC_* must be read as literal `process.env.NAME` so Next can inline
 * them into client bundles, so they are listed out rather than looked up by name.
 */
export const publicReaders = {
  NEXT_PUBLIC_SUPABASE_URL: () => process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: () => process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  NEXT_PUBLIC_GUIDE_VIDEO_URL: () => process.env.NEXT_PUBLIC_GUIDE_VIDEO_URL,
  NEXT_PUBLIC_RAZORPAY_KEY_ID: () => process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: () => process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
  NEXT_PUBLIC_SITE_URL: () => process.env.NEXT_PUBLIC_SITE_URL,
};

export const publicOptional = [
  // A public video URL (the guide is shown before sign-in). When empty the
  // sign-in card keeps the plain thumbnail.
  "NEXT_PUBLIC_GUIDE_VIDEO_URL",
  // When empty the Turnstile widget is not rendered. The secret key lives in
  // the Supabase dashboard, not here.
  "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
  // Not read anywhere yet.
  "NEXT_PUBLIC_SITE_URL",
] as const;

export const publicEnv = createEnv(publicReaders, publicOptional);
