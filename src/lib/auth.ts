import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Role = "customer" | "employee" | "admin";
export type Profile = { id: string; role: Role; full_name: string | null; company: string | null; phone: string | null; email: string | null };

export async function getSession() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return { supabase: null, user: null, profile: null };
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { supabase, user: null, profile: null };
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", data.user.id).single<Profile>();
  return { supabase, user: data.user, profile };
}

/** Use at the top of every protected page and server action. */
export async function requireRole(roles: Role[]) {
  const { supabase, user, profile } = await getSession();
  if (!supabase || !user || !profile) redirect("/login");
  if (!roles.includes(profile.role)) redirect(homeFor(profile.role));
  return { supabase, user, profile };
}

export function homeFor(role: Role) {
  return role === "admin" ? "/admin" : role === "employee" ? "/crew" : "/portal";
}
