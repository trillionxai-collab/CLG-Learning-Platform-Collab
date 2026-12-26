import { PasswordForm } from "@/components/profile/PasswordForm";
import { SettingPage } from "@/components/profile/SettingPage";
import { getViewer } from "@/lib/access";

export default async function PasswordPage() {
  await getViewer(); // signed-in learners only
  return (
    <SettingPage title="Change password">
      <PasswordForm />
    </SettingPage>
  );
}
