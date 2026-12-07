import { AuthForms } from "./AuthForms";

export default async function AuthPage({ searchParams }: PageProps<"/auth">) {
  const { tab } = await searchParams;
  return <AuthForms initialTab={tab === "signup" ? "signup" : "signin"} />;
}
