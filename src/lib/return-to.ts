/**
 * Where a resource page goes back to after save, cancel or delete. Only a
 * path inside the content admin is taken (`/admin/content`, `/admin/content/…`
 * or `/admin/content?…`), never another site, `//`, `\` or `..`.
 */
export function safeReturnTo(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  if (value.includes("//") || value.includes("\\") || value.includes("..")) return fallback;
  const inside = value === "/admin/content" || value.startsWith("/admin/content/") || value.startsWith("/admin/content?");
  return inside ? value : fallback;
}
