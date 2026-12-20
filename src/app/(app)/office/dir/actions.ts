"use server";
import { revalidatePath } from "next/cache";
import { FINANCE, requireRole } from "@/lib/auth";
import { back } from "@/lib/flash";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function saveRegistration(form: FormData) {
  const { supabase } = await requireRole(FINANCE);
  if (!s(form, "registration_no")) back("/office/dir?tab=registrations", "error", "Enter the DIR registration number.");
  const { error } = await supabase.from("dir_registrations").insert({
    registration_no: s(form, "registration_no"), legal_name: s(form, "legal_name") || null,
    issued_on: s(form, "issued_on") || null, expires_on: s(form, "expires_on") || null,
    status: s(form, "status") || "Current", notes: s(form, "notes") || null,
    source_system: s(form, "source_system") || null, source_id: s(form, "source_id") || null,
  });
  if (error) back("/office/dir?tab=registrations", "error", error.message);
  revalidatePath("/office/dir");
  back("/office/dir?tab=registrations", "ok", "DIR registration saved.");
}

export async function saveEcpr(form: FormData) {
  const { supabase } = await requireRole(FINANCE);
  if (!s(form, "project_id") || !s(form, "week_ending")) back("/office/dir?tab=ecpr", "error", "Choose the project and week ending.");
  const { error } = await supabase.from("dir_ecpr_submissions").insert({
    project_id: s(form, "project_id"), week_ending: s(form, "week_ending"),
    status: s(form, "status") || "Draft", confirmation_ref: s(form, "confirmation_ref") || null,
    filing_ref: s(form, "filing_ref") || null, notes: s(form, "notes") || null,
    submitted_at: s(form, "status") === "Submitted" ? new Date().toISOString() : null,
    source_system: s(form, "source_system") || null, source_id: s(form, "source_id") || null,
  });
  if (error) back("/office/dir?tab=ecpr", "error", error.message);
  revalidatePath("/office/dir");
  back("/office/dir?tab=ecpr", "ok", "Certified payroll submission saved. Pay amounts stay in QuickBooks.");
}

export async function saveDirCase(form: FormData) {
  const { supabase } = await requireRole(FINANCE);
  if (!s(form, "case_number")) back("/office/dir?tab=cases", "error", "Enter the case number.");
  const { error } = await supabase.from("dir_compliance_cases").insert({
    case_number: s(form, "case_number"), agency: s(form, "agency") || "DLSE",
    project_id: s(form, "project_id") || null, status: s(form, "status") || "Open",
    notice_date: s(form, "notice_date") || null, response_due: s(form, "response_due") || null,
    response_date: s(form, "response_date") || null, summary: s(form, "summary") || null,
    source_system: s(form, "source_system") || null, source_id: s(form, "source_id") || null,
  });
  if (error) back("/office/dir?tab=cases", "error", error.message);
  revalidatePath("/office/dir");
  back("/office/dir?tab=cases", "ok", "Compliance case saved.");
}
