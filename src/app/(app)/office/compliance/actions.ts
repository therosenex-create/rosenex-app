"use server";
import { revalidatePath } from "next/cache";
import { FINANCE, OFFICE, requireRole } from "@/lib/auth";
import { back } from "@/lib/flash";

export async function deleteDoc(form: FormData) {
  const { supabase } = await requireRole(FINANCE);
  const id = String(form.get("id") ?? "");
  const { data } = await supabase.from("company_documents").select("path").eq("id", id).maybeSingle();
  const { error } = await supabase.from("company_documents").delete().eq("id", id);
  if (error) back("/office/compliance", "error", error.message);
  if (data?.path) await supabase.storage.from("company-docs").remove([data.path]);
  revalidatePath("/office/compliance");
  back("/office/compliance", "ok", "Document deleted.");
}

export async function reviewEmployeeDocument(form: FormData) {
  const { supabase } = await requireRole(OFFICE);
  const id = String(form.get("id") ?? "");
  const status = String(form.get("status") ?? "");
  const note = String(form.get("note") ?? "").trim();
  const { error } = await supabase.rpc("review_employee_document", { p_id: id, p_status: status, p_note: note || null });
  if (error) back("/office/compliance", "error", error.message);
  revalidatePath("/office/compliance");
  revalidatePath("/documents");
  back("/office/compliance", "ok", "Review saved.");
}

export async function runReminders() {
  const { supabase } = await requireRole(OFFICE);
  const { data, error } = await supabase.rpc("send_expiry_reminders");
  if (error) back("/office/compliance", "error", error.message);
  back("/office/compliance", "ok", `${data ?? 0} reminder${data === 1 ? "" : "s"} sent.`);
}
