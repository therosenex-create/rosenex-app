"use server";
import { revalidatePath } from "next/cache";
import { STAFF, isOffice, requireRole } from "@/lib/auth";
import { APPROVAL_KINDS, OFFICE_KINDS, type ApprovalKind } from "@/lib/approvals";
import { back } from "@/lib/flash";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const money = (v: string) => { const n = Number(v.replace(/[$,\s]/g, "")); return v && Number.isFinite(n) ? n : null; };

export async function createApproval(form: FormData) {
  const { supabase, profile } = await requireRole(STAFF);
  const kind = s(form, "kind") as ApprovalKind;
  if (!APPROVAL_KINDS.includes(kind)) back("/approvals", "error", "Pick a request type.");
  if (OFFICE_KINDS.includes(kind) && !isOffice(profile.role)) back("/approvals", "error", "Only office staff can raise that request.");
  const title = s(form, "title");
  if (!title) back("/approvals", "error", "Give the request a short title.");
  const amount = money(s(form, "amount"));
  if ((kind === "Purchase" || kind === "Change order") && amount == null) back("/approvals", "error", "Enter the amount.");
  const start = s(form, "start_date") || null, end = s(form, "end_date") || null;
  if (kind === "Time off" && !start) back("/approvals", "error", "Enter the first day off.");
  if (start && end && end < start) back("/approvals", "error", "The last day can't be before the first day.");
  const { data, error } = await supabase.from("approvals").insert({
    kind, title, details: s(form, "details") || null, amount, project_id: s(form, "project_id") || null,
    start_date: start, end_date: end || start, requested_by: profile.id,
  }).select("id").single();
  if (error) back("/approvals", "error", error.message);
  revalidatePath("/approvals");
  back(`/approvals/${data!.id}`, "ok", "Request sent. The approvers have been notified.");
}

export async function decideApproval(form: FormData) {
  const { supabase } = await requireRole(STAFF);
  const id = s(form, "id");
  const approve = s(form, "decision") === "approve";
  const { error } = await supabase.rpc("decide_approval", { p_id: id, p_approve: approve, p_note: s(form, "note") || null });
  if (error) back(`/approvals/${id}`, "error", error.message);
  revalidatePath("/approvals");
  back(`/approvals/${id}`, "ok", approve ? "Approved. The requester was notified." : "Rejected. The requester was notified.");
}

export async function cancelApproval(form: FormData) {
  const { supabase } = await requireRole(STAFF);
  const id = s(form, "id");
  const { error } = await supabase.rpc("cancel_approval", { p_id: id });
  if (error) back(`/approvals/${id}`, "error", error.message);
  revalidatePath("/approvals");
  back(`/approvals/${id}`, "ok", "Request cancelled.");
}
