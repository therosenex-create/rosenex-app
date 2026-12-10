"use server";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";

export type AccState = { message?: string; error?: string };

export async function updateProfile(_p: AccState, form: FormData): Promise<AccState> {
  const { supabase, profile } = await requireRole(["customer", "employee", "admin"]);
  const { error } = await supabase.from("profiles").update({
    full_name: String(form.get("full_name") ?? ""), company: String(form.get("company") ?? ""), phone: String(form.get("phone") ?? ""),
  }).eq("id", profile.id);
  revalidatePath("/account");
  return error ? { error: error.message } : { message: "Saved." };
}

export async function changePassword(_p: AccState, form: FormData): Promise<AccState> {
  const { supabase } = await requireRole(["customer", "employee", "admin"]);
  const password = String(form.get("password") ?? "");
  if (password.length < 8) return { error: "Use at least 8 characters." };
  const { error } = await supabase.auth.updateUser({ password });
  return error ? { error: error.message } : { message: "Password updated." };
}
