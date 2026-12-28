/**
 * The affiliate demo: `/demo` (sign-in) and `/partner` (the pages), filled with
 * sample data to show the client. Only on this machine and on Vercel's test
 * versions, never on the live site.
 */
export const DEMO_COOKIE = "affiliate_demo";

export function demoOn(): boolean {
  return process.env.VERCEL_ENV ? process.env.VERCEL_ENV === "preview" : process.env.NODE_ENV === "development";
}
