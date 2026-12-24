"use server";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { PAYROLL_ROLES } from "@/lib/approvals";
import { back } from "@/lib/flash";
import { isIsoDate } from "@/lib/payPeriods";
import { buildApprovedHoursWorkbook, loadReportInput } from "@/lib/timesheetReport";
import { sha256Hex } from "@/lib/xlsx";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const path = (f: FormData) => `/office/attendance/review?from=${s(f, "from")}&to=${s(f, "to")}`;

async function officer() {
  const ctx = await requireRole(PAYROLL_ROLES);
  const assurance = await ctx.supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance.data?.currentLevel !== "aal2") back("/office/attendance/review", "error", "Two-factor sign-in is required for hours review.");
  return ctx;
}

export async function runReview(form: FormData) {
  const { supabase } = await officer();
  const from = s(form, "from"), to = s(form, "to");
  if (!isIsoDate(from) || !isIsoDate(to)) back(path(form), "error", "Choose a valid period.");
  const { error } = await supabase.rpc("run_attendance_review", { p_from: from, p_to: to });
  if (error) back(path(form), "error", error.message);
  revalidatePath("/office/attendance/review");
  back(path(form), "ok", "Hours review finished. Findings are advisory. Punches were not changed.");
}

export async function resolveFinding(form: FormData) {
  const { supabase } = await requireRole(["project_manager", "finance", "executive", "admin"]);
  const { error } = await supabase.rpc("resolve_attendance_finding", { p_id: s(form, "id"), p_note: s(form, "note") || null });
  if (error) back(path(form), "error", error.message);
  revalidatePath("/office/attendance/review");
  back(path(form), "ok", "Finding marked resolved.");
}

export async function approvePeriod(form: FormData) {
  const { supabase, profile } = await officer();
  const from = s(form, "from"), to = s(form, "to");
  if (!isIsoDate(from) || !isIsoDate(to)) back(path(form), "error", "Choose a valid period.");
  const input = await loadReportInput(supabase, { from, to, employee: "all", includeQboIds: true, selfId: profile.id, office: true });
  const bytes = buildApprovedHoursWorkbook(input);
  const hash = await sha256Hex(bytes);
  const { error } = await supabase.rpc("approve_pay_period", { p_from: from, p_to: to, p_sha256: hash, p_note: s(form, "note") || null });
  if (error) back(path(form), "error", error.message);
  revalidatePath("/office/attendance/review");
  back(path(form), "ok", "Period approved. Accounting can download the hours file and enter it in QuickBooks.");
}
