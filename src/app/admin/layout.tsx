import { notFound } from "next/navigation";
import { AdminShell } from "@/components/shell/AdminShell";
import { getViewer } from "@/lib/access";
import { createServerClient } from "@/lib/supabase/server";

/**
 * The admin gate. The proxy routes on the JWT's role claim, which can be up
 * to an hour old, so this asks the database (`is_admin()`) before anything
 * else loads. Anyone else gets a plain 404, as if the section did not exist.
 */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const supabase = await createServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims.sub) notFound();

  const { data: isAdmin, error } = await supabase.rpc("is_admin");
  if (error) throw new Error(`Could not check admin access: ${error.message}`);
  if (isAdmin !== true) notFound();

  const viewer = await getViewer();
  return <AdminShell viewer={viewer}>{children}</AdminShell>;
}
