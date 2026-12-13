import type { Role } from "@/lib/auth";
import { weekDays, weekStart } from "@/lib/time";

export type Timesheet = {
  id: string; user_id: string; week_start: string; status: "Draft" | "Submitted" | "Approved" | "Rejected" | "Locked";
  regular_hours: number; overtime_hours: number; double_hours: number; employee_note: string | null;
  submitted_at: string | null; reviewed_by: string | null; reviewed_at: string | null; review_note: string | null;
  locked_by: string | null; locked_at: string | null;
};
export type Approval = {
  id: string; kind: ApprovalKind; title: string; details: string | null; amount: number | null;
  project_id: string | null; bid_id: string | null; start_date: string | null; end_date: string | null;
  requested_by: string; status: "Pending" | "Approved" | "Rejected" | "Cancelled";
  decided_by: string | null; decided_at: string | null; decision_note: string | null; created_at: string;
};

export const APPROVAL_KINDS = ["Time off", "Purchase", "Change order", "Bid sign-off", "Other"] as const;
export type ApprovalKind = (typeof APPROVAL_KINDS)[number];
/** Kinds that only office staff may raise. */
export const OFFICE_KINDS: ApprovalKind[] = ["Change order", "Bid sign-off"];
export const PURCHASE_LIMIT_PM = 5000;

/** Mirrors public.approver_roles() in the database (the database is the authority). */
export function approverRoles(kind: string, amount: number | null): Role[] {
  if (kind === "Time off") return ["project_manager", "executive", "admin"];
  if (kind === "Purchase" && (amount ?? 0) <= PURCHASE_LIMIT_PM) return ["project_manager", "executive", "admin"];
  return ["executive", "admin"];
}
export const TIME_APPROVERS: Role[] = ["project_manager", "executive", "admin"];
export const PAYROLL_ROLES: Role[] = ["finance", "executive", "admin"];

/** Monday (YYYY-MM-DD, Pacific) of the week `back` weeks ago. */
export const mondayKey = (back = 0) => weekDays(weekStart(back))[0];
/** The seven YYYY-MM-DD days of the week starting on Monday `monday`. */
export function daysOf(monday: string) {
  const [y, m, d] = monday.split("-").map(Number);
  return Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10));
}
export const isMonday = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + "T12:00:00Z").getUTCDay() === 1;
/** UTC range that safely covers a Pacific week (filter precisely with dayKey afterwards). */
export function weekRange(monday: string) {
  const start = new Date(monday + "T00:00:00Z");
  return { from: new Date(start.getTime() - 864e5).toISOString(), to: new Date(start.getTime() + 8 * 864e5).toISOString() };
}

/** California daily/weekly overtime split for display; mirrors public.week_hours(). */
export function otSplit(perDay: number[]) {
  const reg = perDay.reduce((t, h) => t + Math.min(h, 8), 0);
  const ot = perDay.reduce((t, h) => t + Math.max(Math.min(h, 12) - 8, 0), 0);
  const dt = perDay.reduce((t, h) => t + Math.max(h - 12, 0), 0);
  return { regular: Math.min(reg, 40), overtime: ot + Math.max(reg - 40, 0), double: dt };
}
