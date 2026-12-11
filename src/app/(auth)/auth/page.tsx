import { signEmbedUrl } from "@/lib/bunny";
import { publicEnv } from "@/lib/env.public";
import { AuthForms } from "./AuthForms";

/** Null when Bunny is not connected yet, so the sign-in page still renders. */
function guideEmbedUrl(videoId: string | undefined): string | null {
  if (!videoId) return null;
  try {
    return signEmbedUrl(videoId);
  } catch {
    return null;
  }
}

export default async function AuthPage({ searchParams }: PageProps<"/auth">) {
  const { tab } = await searchParams;
  // Signed on the server (the token key is a secret) and passed down as a URL.
  // With no guide video configured (or no Bunny keys) the card keeps the plain
  // thumbnail.
  return (
    <AuthForms
      initialTab={tab === "signup" ? "signup" : "signin"}
      guideEmbedUrl={guideEmbedUrl(publicEnv.NEXT_PUBLIC_GUIDE_VIDEO_ID)}
    />
  );
}
