"use server";
import { revalidatePath } from "next/cache";
import { ADMIN, requireRole } from "@/lib/auth";
import { PAYROLL_ROLES, TIME_APPROVERS, isMonday } from "@/lib/approvals";
import { back } from "@/lib/flash";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const path = (f: FormData) => `/office/timesheets?week=${isMonday(s(f, "week")) ? s(f, "week") : ""}`;

export async function reviewTimesheet(form: FormData) {
  const { supabase } = await requireRole(TIME_APPROVERS);
  const approve = s(form, "decision") === "approve";
  const { error } = await supabase.rpc("review_timesheet", { p_id: s(form, "id"), p_approve: approve, p_note: s(form, "note") || null });
  if (error) back(path(form), "error", error.message);
  revalidatePath("/office/timesheets");
  back(path(form), "ok", approve ? "Timesheet approved." : "Timesheet sent back to the employee.");
}

export async function approveAll(form: FormData) {
  const { supabase, profile } = await requireRole(TIME_APPROVERS);
  const week = s(form, "week");
  const { data } = await supabase.from("timesheets").select("id,user_id").eq("week_start", week).eq("status", "Submitted");
  const mine = (data ?? []).filter((t) => t.user_id !== profile.id);
  for (const t of mine) {
    const { error } = await supabase.rpc("review_timesheet", { p_id: t.id, p_approve: true, p_note: null });
    if (error) back(path(form), "error", error.message);
  }
  revalidatePath("/office/timesheets");
  back(path(form), "ok", `${mine.length} timesheet${mine.length === 1 ? "" : "s"} approved.`);
}

export async function reopenTimesheet(form: FormData) {
  const { supabase } = await requireRole(ADMIN);
  const { error } = await supabase.rpc("reopen_timesheet", { p_id: s(form, "id"), p_note: s(form, "note") || "Reopened for corrections" });
  if (error) back(path(form), "error", error.message);
  revalidatePath("/office/timesheets");
  back(path(form), "ok", "Timesheet reopened. The employee was notified.");
}

export async function lockWeek(form: FormData) {
  const { supabase } = await requireRole(PAYROLL_ROLES);
  const { data, error } = await supabase.rpc("lock_timesheets", { p_week: s(form, "week") });
  if (error) back(path(form), "error", error.message);
  revalidatePath("/office/timesheets");
  back(path(form), "ok", `Payroll locked for ${data ?? 0} approved timesheet${data === 1 ? "" : "s"}.`);
}
