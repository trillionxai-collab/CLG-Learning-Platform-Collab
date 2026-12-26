import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";

export type PaymentSettings = {
  /** Off: everyone who joins gets all courses free, for good. */
  enabled: boolean;
  feePaise: number;
};

/**
 * The admin's payment switch and platform fee (`payment_settings`, one row the
 * browser cannot read). Read once per request. Whether a learner has access is
 * decided by `has_platform_access()` in the database, not here.
 */
export const getPaymentSettings = cache(async (): Promise<PaymentSettings> => {
  const { data, error } = await createAdminClient().from("payment_settings").select("enabled, fee_paise").single();
  if (error) throw new Error(`Could not load payment settings: ${error.message}`);
  return { enabled: data.enabled, feePaise: data.fee_paise };
});
