import "server-only";
import { z } from "zod";
import {
  parseWith,
  publicSchema,
  readPublicEnv,
  type PublicEnv,
} from "./env.public";

/**
 * Server-only environment: secrets plus the public variables. Never import
 * this from client code (the `server-only` import fails the build if you do);
 * use `publicEnv` from `./env.public` there.
 */

const required = z.string().min(1);

export const serverSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: required,
  // Bunny Stream
  BUNNY_LIBRARY_ID: required,
  BUNNY_API_KEY: required, // library API key
  BUNNY_TOKEN_KEY: required, // token authentication key
  // Optional: overrides the Stream API base URL. Only for tests (a local mock).
  BUNNY_API_BASE: z.string().optional(),
  // Razorpay
  RAZORPAY_KEY_ID: required,
  RAZORPAY_KEY_SECRET: required,
  RAZORPAY_WEBHOOK_SECRET: required,
  // Optional: overrides the Orders API base URL. Only for tests (a local mock).
  RAZORPAY_API_BASE: z.string().optional(),
});

const schema = publicSchema.extend(serverSchema.shape);

export type Env = PublicEnv & z.infer<typeof serverSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  return parseWith(schema, source);
}

let cached: Env | undefined;

function load(): Env {
  cached ??= parseEnv({
    ...readPublicEnv(),
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    BUNNY_LIBRARY_ID: process.env.BUNNY_LIBRARY_ID,
    BUNNY_API_KEY: process.env.BUNNY_API_KEY,
    BUNNY_TOKEN_KEY: process.env.BUNNY_TOKEN_KEY,
    BUNNY_API_BASE: process.env.BUNNY_API_BASE || undefined,
    RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID,
    RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET,
    RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET,
    RAZORPAY_API_BASE: process.env.RAZORPAY_API_BASE || undefined,
  });
  return cached;
}

/**
 * Validated server environment. Validation runs on first property access, not
 * at import, so unit tests and `next build` work without the variables set;
 * a missing variable throws a clear error the first time it is used.
 */
export const env = new Proxy({} as Env, {
  get: (_target, key: string) => load()[key as keyof Env],
});
