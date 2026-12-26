import { PurchaseHistory } from "@/components/profile/PurchaseHistory";
import { SettingPage } from "@/components/profile/SettingPage";
import { getViewer } from "@/lib/access";
import { getPurchases } from "@/lib/library";

export default async function PurchasesPage() {
  const { userId } = await getViewer();
  return (
    <SettingPage title="Purchase history" rows>
      <PurchaseHistory purchases={await getPurchases(userId)} />
    </SettingPage>
  );
}
