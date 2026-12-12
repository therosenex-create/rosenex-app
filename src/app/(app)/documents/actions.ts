"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { back } from "@/lib/flash";

export async function withdrawMyDocument(form: FormData) {
  const { supabase, profile } = await getSession();
  if (!supabase || !profile) redirect("/login");
  const id = String(form.get("id") ?? "");
  const { error } = await supabase.rpc("withdraw_own_employee_document", { p_id: id });
  if (error) back("/documents", "error", error.message);
  revalidatePath("/documents");
  back("/documents", "ok", "That submission was withdrawn. The file stays on record.");
}
