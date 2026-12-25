import Link from "next/link";
import { Icon } from "@/components/ui/Icon";

/**
 * "Security & Password" row. A new password needs a code by email or WhatsApp
 * first, so this opens the same reset flow as "Forgot password".
 */
export function SecurityPassword() {
  return (
    <Link
      href="/auth/forgot"
      className="flex w-full items-center justify-between gap-gutter-md p-gutter-md text-left hover:bg-surface-container-low"
    >
      <span className="flex items-center gap-gutter-sm">
        <Icon name="lock" className="text-title-md text-on-surface-variant" />
        <span className="font-body text-body-md text-on-surface">Security &amp; Password</span>
      </span>
      <Icon name="chevron_right" className="text-title-md text-on-surface-variant" />
    </Link>
  );
}
