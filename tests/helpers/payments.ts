import { adminClient } from "./db";

/** Sets the payment switch and the fee directly in the local database. */
export async function setPayments(enabled: boolean, feeRupees = 199): Promise<void> {
  const { data, error } = await adminClient()
    .from("payment_settings")
    .update({ enabled, fee_paise: feeRupees * 100 })
    .eq("id", true)
    .select("id");
  if (error) throw error;
  if (data.length !== 1) throw new Error("payment_settings has no row: run the migrations");
}

export async function getPayments(): Promise<{ enabled: boolean; fee_paise: number }> {
  const { data, error } = await adminClient().from("payment_settings").select("enabled, fee_paise").single();
  if (error) throw error;
  return data;
}
