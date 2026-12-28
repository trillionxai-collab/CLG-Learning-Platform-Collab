"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DEMO_COOKIE, demoOn } from "@/lib/demo";

/** Opens sample pages only, so the details are not a secret worth guarding. */
export async function demoSignIn(username: string, password: string): Promise<{ error: string }> {
  const name = username.toLowerCase().replace(/[\s._-]/g, "");
  if (!demoOn() || name !== "demoaffiliate" || password.trim() !== "12345678") {
    return { error: "Wrong username or password." };
  }
  (await cookies()).set(DEMO_COOKIE, "1", { httpOnly: true, sameSite: "lax", path: "/" });
  redirect("/partner");
}

export async function demoSignOut() {
  (await cookies()).delete(DEMO_COOKIE);
  redirect("/demo");
}
