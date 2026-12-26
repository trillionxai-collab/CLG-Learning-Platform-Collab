import { ContactForm } from "@/components/profile/ContactForm";
import { SettingPage } from "@/components/profile/SettingPage";
import { VerifyEmail } from "@/components/profile/VerifyEmail";
import { getViewer } from "@/lib/access";

export default async function ContactPage() {
  const { email, emailVerified, phone } = await getViewer();
  return (
    <SettingPage title="Email and mobile">
      {!emailVerified && <VerifyEmail email={email} />}
      <ContactForm email={email} emailVerified={emailVerified} phone={phone} />
    </SettingPage>
  );
}
