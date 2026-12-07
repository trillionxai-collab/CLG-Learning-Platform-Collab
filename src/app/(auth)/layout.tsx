import Link from "next/link";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-gutter-md bg-surface-container-low px-gutter-md py-gutter-lg md:px-gutter-lg md:py-gutter-xl">
      {children}
      <p className="px-gutter-md text-center font-body text-body-sm text-on-surface-variant">
        By continuing, you agree to Cannalogic&apos;s{" "}
        <Link href="/terms" className="hover:underline">Terms</Link> &amp;{" "}
        <Link href="/privacy" className="hover:underline">Privacy Policy</Link>.
      </p>
    </div>
  );
}
