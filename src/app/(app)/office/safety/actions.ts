"use server";
import { revalidatePath } from "next/cache";
import { OFFICE, requireRole } from "@/lib/auth";
import { SAFETY_RECORDS_RESTRICTED } from "@/lib/crewAccess";
import { back } from "@/lib/flash";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function saveIncident(form: FormData) {
  const { supabase, profile } = await requireRole(OFFICE);
  if (profile.role === "executive") back("/office/safety?tab=incidents", "error", SAFETY_RECORDS_RESTRICTED);
  if (!s(form, "incident_date") || !s(form, "description")) back("/office/safety?tab=incidents", "error", "Enter the date and what happened.");
  const { error } = await supabase.from("safety_incidents").insert({
    project_id: s(form, "project_id") || null, employee_id: s(form, "employee_id") || null,
    incident_date: s(form, "incident_date"), incident_type: s(form, "incident_type"),
    severity: s(form, "severity") || "Recordable", description: s(form, "description"),
    corrective_action: s(form, "corrective_action") || null, status: s(form, "status") || "Open",
    source_system: s(form, "source_system") || null, source_id: s(form, "source_id") || null,
  });
  if (error) back("/office/safety?tab=incidents", "error", error.message);
  revalidatePath("/office/safety");
  back("/office/safety?tab=incidents", "ok", "Incident saved.");
}

export async function saveTraining(form: FormData) {
  const { supabase, profile } = await requireRole(OFFICE);
  if (profile.role === "executive") back("/office/safety?tab=training", "error", SAFETY_RECORDS_RESTRICTED);
  if (!s(form, "employee_id") || !s(form, "course") || !s(form, "completed_on")) {
    back("/office/safety?tab=training", "error", "Choose the person, course, and completion date.");
  }
  const { error } = await supabase.from("safety_training_records").insert({
    employee_id: s(form, "employee_id"), course: s(form, "course"), provider: s(form, "provider") || null,
    completed_on: s(form, "completed_on"), expires_on: s(form, "expires_on") || null, notes: s(form, "notes") || null,
    source_system: s(form, "source_system") || null, source_id: s(form, "source_id") || null,
  });
  if (error) back("/office/safety?tab=training", "error", error.message);
  revalidatePath("/office/safety");
  back("/office/safety?tab=training", "ok", "Training record saved.");
}

export async function updateIncidentStatus(form: FormData) {
  const { supabase } = await requireRole(["admin"]);
  const id = s(form, "id");
  const status = s(form, "status");
  if (!["Open", "Investigating", "Closed"].includes(status)) back("/office/safety?tab=incidents", "error", "Choose a status.");
  const { error } = await supabase.from("safety_incidents").update({ status }).eq("id", id);
  if (error) back("/office/safety?tab=incidents", "error", error.message);
  revalidatePath("/office/safety");
  back("/office/safety?tab=incidents", "ok", "Incident status saved.");
}

export async function saveInspection(form: FormData) {
  const { supabase, profile } = await requireRole(OFFICE);
  if (profile.role === "executive") back("/office/safety?tab=inspections", "error", SAFETY_RECORDS_RESTRICTED);
  if (!s(form, "inspection_date")) back("/office/safety?tab=inspections", "error", "Enter the inspection date.");
  const { error } = await supabase.from("safety_inspections").insert({
    project_id: s(form, "project_id") || null, inspection_date: s(form, "inspection_date"),
    inspector: s(form, "inspector") || null, inspection_type: s(form, "inspection_type") || "Jobsite",
    result: s(form, "result") || "Pass", findings: s(form, "findings") || null,
    source_system: s(form, "source_system") || null, source_id: s(form, "source_id") || null,
  });
  if (error) back("/office/safety?tab=inspections", "error", error.message);
  revalidatePath("/office/safety");
  back("/office/safety?tab=inspections", "ok", "Inspection saved.");
}

export async function saveArchiveForm(form: FormData) {
  const { supabase, profile } = await requireRole(OFFICE);
  if (profile.role === "executive") back("/office/safety?tab=archive", "error", SAFETY_RECORDS_RESTRICTED);
  const fileName = s(form, "file_name") || "signed-form.pdf";
  const path = s(form, "storage_path");
  if (!path) back("/office/safety?tab=archive", "error", "Upload the signed form after saving, or enter the stored file path.");
  const { error } = await supabase.from("safety_form_archives").insert({
    project_id: s(form, "project_id") || null, form_type: s(form, "form_type") || "Other",
    form_date: s(form, "form_date") || null, description: s(form, "description") || null,
    storage_path: path, file_name: fileName,
    source_system: s(form, "source_system") || null, source_id: s(form, "source_id") || null,
  });
  if (error) back("/office/safety?tab=archive", "error", error.message);
  revalidatePath("/office/safety");
  back("/office/safety?tab=archive", "ok", "Historical signed form archived. Live safety forms still need a signature in the app.");
}
