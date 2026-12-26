import { EditNamePhoto } from "@/components/profile/EditNamePhoto";
import { SettingPage } from "@/components/profile/SettingPage";
import { getViewer } from "@/lib/access";

export default async function EditProfilePage() {
  const { userId, fullName, email, avatarUrl } = await getViewer();
  return (
    <SettingPage title="Edit profile">
      <EditNamePhoto userId={userId} fullName={fullName} email={email} avatarUrl={avatarUrl} />
    </SettingPage>
  );
}
