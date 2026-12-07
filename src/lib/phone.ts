/**
 * Indian mobile numbers. Stored and sent to Supabase Auth as E.164
 * (`+91XXXXXXXXXX`); shown to people as `+91 XXXXX XXXXX`.
 */

/**
 * Accepts the usual ways people type a number (`98765 43210`, `098765 43210`,
 * `+91 98765 43210`, `919876543210`) and returns `+91XXXXXXXXXX`, or null if
 * it is not a valid Indian mobile (10 digits starting 6-9).
 */
export function normalizeIndianMobile(input: string): string | null {
  const cleaned = input.trim().replace(/[\s\-().]/g, "");
  if (!/^\+?\d+$/.test(cleaned)) return null;

  let digits = cleaned.replace(/^\+/, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);

  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
}

/** `+919876543210` becomes `+91 98765 43210`. Other input is returned as is. */
export function formatIndianMobile(e164: string): string {
  const match = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return match ? `+91 ${match[1]} ${match[2]}` : e164;
}
