import { publicEnv } from "@/lib/env.public";
import { AuthForms } from "./AuthForms";

export default async function AuthPage({ searchParams }: PageProps<"/auth">) {
  const { tab } = await searchParams;
  // The guide video is public (shown before sign-in), so its URL comes straight
  // from the environment. With none configured the card keeps the plain
  // thumbnail.
  return (
    <AuthForms
      initialTab={tab === "signup" ? "signup" : "signin"}
      guideVideoUrl={publicEnv.NEXT_PUBLIC_GUIDE_VIDEO_URL ?? null}
    />
  );
}
