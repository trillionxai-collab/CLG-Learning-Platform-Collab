import { setPayments } from "../helpers/payments";

/**
 * Every spec but payments.spec.ts expects payments on at ₹199. Set at the
 * start of each run, so a run that was stopped halfway cannot break the next.
 */
export default async function globalSetup() {
  await setPayments(true);
}
