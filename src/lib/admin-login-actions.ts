"use server";

import { redirect } from "next/navigation";
import { checkAdminLogin, clearAdminCookie, setAdminCookie } from "@/lib/admin-session";

export type AdminLoginState = { error: string } | undefined;

export async function adminLogin(_: AdminLoginState, form: FormData): Promise<AdminLoginState> {
  const username = String(form.get("username") ?? ""), password = String(form.get("password") ?? "");
  if (!username.trim() || !password) return { error: "Enter the username and password." };
  const r = await checkAdminLogin(username, password);
  if (!r.ok) return { error: r.error };
  await setAdminCookie(r.token);
  redirect("/admin");
}

export async function adminLogout() {
  await clearAdminCookie();
  redirect("/admin/login");
}
