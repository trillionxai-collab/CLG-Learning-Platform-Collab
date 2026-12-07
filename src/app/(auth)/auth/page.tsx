import { signEmbedUrl } from "@/lib/bunny";
import { publicEnv } from "@/lib/env.public";
import { AuthForms } from "./AuthForms";

export default async function AuthPage({ searchParams }: PageProps<"/auth">) {
  const { tab } = await searchParams;
  // Signed on the server (the token key is a secret) and passed down as a URL.
  // With no guide video configured the card keeps the plain thumbnail.
  const guideVideoId = publicEnv.NEXT_PUBLIC_GUIDE_VIDEO_ID;
  return (
    <AuthForms
      initialTab={tab === "signup" ? "signup" : "signin"}
      guideEmbedUrl={guideVideoId ? signEmbedUrl(guideVideoId) : null}
    />
  );
}
