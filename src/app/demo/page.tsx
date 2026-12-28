import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AuthCard, AuthScene } from "@/components/auth/AuthScene";
import { demoOn } from "@/lib/demo";
import { DemoSignIn } from "./DemoSignIn";

export const metadata: Metadata = { title: "Cannalogic Partner (demo)", robots: { index: false } };

export default function DemoPage() {
  if (!demoOn()) notFound();
  return (
    <AuthScene>
      <main className="relative z-10 mx-auto flex w-full max-w-[440px] flex-1 flex-col lg:flex-none">
        <AuthCard>
          <h1 className="text-[26px] font-extrabold leading-tight tracking-tight text-forest">Partner sign in</h1>
          <p className="mb-6 mt-1 text-[13px] text-ink/70">Demo with sample learners and numbers.</p>
          <DemoSignIn />
        </AuthCard>
      </main>
    </AuthScene>
  );
}
