"use server";
import { revalidatePath } from "next/cache";
import { ADMIN, requireRole } from "@/lib/auth";
import { back } from "@/lib/flash";

const PAYROLL_ROLES = ["finance", "executive", "admin"] as const;

export async function approvePayrollBatch(form: FormData) {
  const { supabase } = await requireRole([...PAYROLL_ROLES]);
  const id = String(form.get("id") ?? "");
  const { error } = await supabase.rpc("finance_approve_batch", { p_batch: id });
  if (error) back("/office/payroll", "error", error.message);
  revalidatePath("/office/payroll");
  back("/office/payroll", "ok", "Finance approved this batch. An administrator can publish it.");
}

export async function publishPayrollBatch(form: FormData) {
  const { supabase } = await requireRole(ADMIN);
  const id = String(form.get("id") ?? "");
  const { error } = await supabase.rpc("publish_payroll_batch", { p_batch: id });
  if (error) back("/office/payroll", "error", error.message);
  revalidatePath("/office/payroll");
  revalidatePath("/documents");
  back("/office/payroll", "ok", "Published. Each person can open the files that match their tax status.");
}

export async function withdrawPayrollDocument(form: FormData) {
  const { supabase } = await requireRole(ADMIN);
  const id = String(form.get("id") ?? "");
  const reason = String(form.get("reason") ?? "").trim();
  const { error } = await supabase.rpc("withdraw_payroll_document", { p_doc: id, p_reason: reason });
  if (error) back("/office/payroll", "error", error.message);
  revalidatePath("/office/payroll");
  back("/office/payroll", "ok", "The document was withdrawn. It stays on record and is hidden from the employee.");
}
