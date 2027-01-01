"use server";
import { revalidatePath } from "next/cache";
import { STAFF, requireRole } from "@/lib/auth";
import { isMonday } from "@/lib/approvals";
import { back } from "@/lib/flash";

export async function submitTimesheet(form: FormData) {
  const { supabase } = await requireRole(STAFF, { skipMfa: true });
  const week = String(form.get("week") ?? "");
  const path = `/timesheets?week=${week}`;
  if (!isMonday(week)) back("/timesheets", "error", "Pick a week to submit.");
  const { error } = await supabase.rpc("submit_timesheet", { p_week: week, p_note: String(form.get("note") ?? "") || null });
  if (error) back(path, "error", error.message);
  revalidatePath("/timesheets");
  back(path, "ok", "Timesheet submitted for approval.");
}
