"use server";
import { revalidatePath } from "next/cache";
import { EVERYONE, requireRole } from "@/lib/auth";

export type AccState = { message?: string; error?: string };

export async function updateProfile(_p: AccState, form: FormData): Promise<AccState> {
  const { supabase, profile } = await requireRole(EVERYONE, { skipMfa: true });
  const { error } = await supabase.from("profiles").update({
    full_name: String(form.get("full_name") ?? ""), company: String(form.get("company") ?? ""), phone: String(form.get("phone") ?? ""),
    ...(form.has("emergency_contact") ? { emergency_contact: String(form.get("emergency_contact") ?? "") || null, emergency_phone: String(form.get("emergency_phone") ?? "") || null } : {}),
  }).eq("id", profile.id);
  revalidatePath("/account");
  return error ? { error: error.message } : { message: "Saved." };
}

export async function changePassword(_p: AccState, form: FormData): Promise<AccState> {
  const { supabase } = await requireRole(EVERYONE, { skipMfa: true });
  const password = String(form.get("password") ?? "");
  if (password.length < 8) return { error: "Use at least 8 characters." };
  const { error } = await supabase.auth.updateUser({ password });
  return error ? { error: error.message } : { message: "Password updated." };
}
