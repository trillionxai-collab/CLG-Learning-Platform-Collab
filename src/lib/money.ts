export const PLATFORM_FEE_PAISE = 19900;

/** Formats an amount in paise as INR, e.g. 19900 -> "₹199", 19950 -> "₹199.50". */
export function formatInr(paise: number): string {
  const whole = paise % 100 === 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(paise / 100);
}
