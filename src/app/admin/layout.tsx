import { AdminShell } from "@/components/shell/AdminShell";
import { getViewer } from "@/lib/access";
import { requireAdmin } from "@/lib/admin-auth";

/**
 * Gates the shell. Every admin page and data function calls `requireAdmin()`
 * itself too: this layout is not re-rendered on client-side navigation.
 */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  await requireAdmin();
  const viewer = await getViewer();
  return <AdminShell viewer={viewer}>{children}</AdminShell>;
}
