"use server";
import { revalidatePath } from "next/cache";
import { FINANCE, requireRole } from "@/lib/auth";
import { COST_CATEGORIES, parseMoney } from "@/lib/finance";
import { back } from "@/lib/flash";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const fin = (pid: string, section = "") => `/projects/${pid}/finance${section ? `#${section}` : ""}`;

export async function saveContract(form: FormData) {
  const { supabase } = await requireRole(FINANCE);
  const pid = s(form, "project_id");
  const { error } = await supabase.from("jobs").update({ contract_value: parseMoney(s(form, "contract_value")), budget: parseMoney(s(form, "budget")) }).eq("id", pid);
  if (error) back(fin(pid), "error", error.message);
  revalidatePath(fin(pid));
  back(fin(pid), "ok", "Contract and budget saved.");
}

export async function addSovItem(form: FormData) {
  const { supabase } = await requireRole(FINANCE);
  const pid = s(form, "project_id");
  const value = parseMoney(s(form, "scheduled_value"));
  if (!s(form, "description") || value == null || value < 0) back(fin(pid), "error", "Enter a description and a scheduled value.");
  const { data: last } = await supabase.from("sov_items").select("line_no").eq("project_id", pid).order("line_no", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from("sov_items").insert({ project_id: pid, line_no: (last?.line_no ?? 0) + 1, description: s(form, "description"), scheduled_value: value });
  if (error) back(fin(pid), "error", error.message);
  revalidatePath(fin(pid));
  back(fin(pid), "ok", "Line added to the schedule of values.");
}

export async function saveSovItem(form: FormData) {
  const { supabase } = await requireRole(FINANCE);
  const pid = s(form, "project_id");
  if (s(form, "op") === "delete") {
    const { error } = await supabase.from("sov_items").delete().eq("id", s(form, "id"));
    if (error) back(fin(pid), "error", error.code === "23503" ? "That line has been billed on a pay application and can't be deleted." : error.message);
    revalidatePath(fin(pid));
    back(fin(pid), "ok", "Line deleted.");
  }
  const value = parseMoney(s(form, "scheduled_value"));
  if (!s(form, "description") || value == null) back(fin(pid), "error", "Enter a description and a scheduled value.");
  const { error } = await supabase.from("sov_items").update({ description: s(form, "description"), scheduled_value: value }).eq("id", s(form, "id"));
  if (error) back(fin(pid), "error", error.message);
  revalidatePath(fin(pid));
  back(fin(pid), "ok", "Line saved.");
}

export async function addChangeOrder(form: FormData) {
  const { supabase } = await requireRole(FINANCE);
  const pid = s(form, "project_id");
  const amount = parseMoney(s(form, "amount"));
  if (!s(form, "title") || amount == null) back(fin(pid), "error", "Enter a title and an amount (use a minus sign for a deduct).");
  const { data: last } = await supabase.from("change_orders").select("co_no").eq("project_id", pid).order("co_no", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from("change_orders").insert({
    project_id: pid, co_no: (last?.co_no ?? 0) + 1, title: s(form, "title"), description: s(form, "description") || null,
    amount, days_added: Math.trunc(Number(s(form, "days_added")) || 0),
  });
  if (error) back(fin(pid), "error", error.message);
  revalidatePath(fin(pid));
  back(fin(pid), "ok", "Change order drafted. Submit it for approval when it's ready.");
}

export async function changeOrderAction(form: FormData) {
  const { supabase } = await requireRole(FINANCE);
  const pid = s(form, "project_id");
  const id = s(form, "id");
  const op = s(form, "op");
  if (op === "submit") {
    const { error } = await supabase.rpc("submit_change_order", { p_id: id });
    if (error) back(fin(pid), "error", error.message);
    revalidatePath(fin(pid));
    back(fin(pid), "ok", "Change order sent to an executive for approval.");
  }
  if (op === "delete") {
    const { error } = await supabase.from("change_orders").delete().eq("id", id);
    if (error) back(fin(pid), "error", error.message);
    revalidatePath(fin(pid));
    back(fin(pid), "ok", "Change order deleted.");
  }
  back(fin(pid), "error", "Unknown action.");
}

export async function createPayApp(form: FormData) {
  const { supabase } = await requireRole(FINANCE);
  const pid = s(form, "project_id");
  const [{ data: last }, { data: sov }, { data: cos }, { data: drafts }] = await Promise.all([
    supabase.from("pay_apps").select("app_no,retention_pct").eq("project_id", pid).order("app_no", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("sov_items").select("id").eq("project_id", pid),
    supabase.from("change_orders").select("id").eq("project_id", pid).eq("status", "Approved"),
    supabase.from("pay_apps").select("id").eq("project_id", pid).eq("status", "Draft"),
  ]);
  if (drafts?.length) back(fin(pid), "error", "Finish or delete the draft pay application first.");
  if (!sov?.length) back(fin(pid), "error", "Set up the schedule of values before billing.");
  const retention = parseMoney(s(form, "retention_pct")) ?? last?.retention_pct ?? 5;
  const { data: app, error } = await supabase.from("pay_apps").insert({
    project_id: pid, app_no: (last?.app_no ?? 0) + 1, period_to: s(form, "period_to") || new Date().toISOString().slice(0, 10), retention_pct: retention,
  }).select("id").single();
  if (error) back(fin(pid), "error", error.message);
  const lines = [...(sov ?? []).map((x) => ({ pay_app_id: app!.id, sov_item_id: x.id })), ...(cos ?? []).map((x) => ({ pay_app_id: app!.id, change_order_id: x.id }))];
  const { error: lerr } = await supabase.from("pay_app_lines").insert(lines);
  if (lerr) { await supabase.from("pay_apps").delete().eq("id", app!.id); back(fin(pid), "error", lerr.message); }
  back(`/projects/${pid}/finance/pay-apps/${app!.id}`, "ok", "Draft pay application created. Enter this period's work for each line.");
}

export async function addJobCost(form: FormData) {
  const { supabase } = await requireRole(FINANCE);
  const pid = s(form, "project_id");
  const amount = parseMoney(s(form, "amount"));
  if (amount == null || !COST_CATEGORIES.includes(s(form, "category"))) back(fin(pid, "costs"), "error", "Enter a category and an amount.");
  const { error } = await supabase.from("job_costs").insert({
    project_id: pid, cost_date: s(form, "cost_date") || new Date().toISOString().slice(0, 10), category: s(form, "category"),
    vendor: s(form, "vendor") || null, description: s(form, "description") || null, invoice_no: s(form, "invoice_no") || null, amount,
  });
  if (error) back(fin(pid, "costs"), "error", error.message);
  revalidatePath(fin(pid));
  back(fin(pid, "costs"), "ok", "Cost recorded.");
}

export async function deleteJobCost(form: FormData) {
  const { supabase } = await requireRole(FINANCE);
  const pid = s(form, "project_id");
  const { error } = await supabase.from("job_costs").delete().eq("id", s(form, "id"));
  if (error) back(fin(pid, "costs"), "error", error.message);
  revalidatePath(fin(pid));
  back(fin(pid, "costs"), "ok", "Cost deleted.");
}

export async function savePayAppLines(form: FormData) {
  const { supabase } = await requireRole(FINANCE);
  const pid = s(form, "project_id"), aid = s(form, "pay_app_id");
  const path = `/projects/${pid}/finance/pay-apps/${aid}`;
  const ids = form.getAll("line_id").map(String);
  for (const id of ids) {
    const tp = parseMoney(s(form, `tp_${id}`)) ?? 0, sm = parseMoney(s(form, `sm_${id}`)) ?? 0;
    if (tp < 0 || sm < 0) back(path, "error", "Amounts can't be negative.");
    const { error } = await supabase.from("pay_app_lines").update({ this_period: tp, stored_materials: sm }).eq("id", id);
    if (error) back(path, "error", error.message);
  }
  const { error } = await supabase.from("pay_apps").update({
    period_to: s(form, "period_to"), retention_pct: parseMoney(s(form, "retention_pct")) ?? 5, notes: s(form, "notes") || null,
  }).eq("id", aid);
  if (error) back(path, "error", error.message);
  revalidatePath(path);
  back(path, "ok", "Saved.");
}

export async function advancePayApp(form: FormData) {
  const { supabase } = await requireRole(FINANCE);
  const pid = s(form, "project_id"), aid = s(form, "pay_app_id");
  const path = `/projects/${pid}/finance/pay-apps/${aid}`;
  const to = s(form, "to");
  if (to === "delete") {
    const { error } = await supabase.from("pay_apps").delete().eq("id", aid);
    if (error) back(path, "error", error.message);
    back(fin(pid), "ok", "Draft pay application deleted.");
  }
  const { error } = await supabase.rpc("pay_app_advance", {
    p_id: aid, p_to: to, p_paid: parseMoney(s(form, "paid_amount")), p_paid_at: s(form, "paid_at") || null, p_ref: s(form, "payment_ref") || null,
  });
  if (error) back(path, "error", error.message);
  revalidatePath(path);
  revalidatePath(fin(pid));
  back(path, "ok", { Submitted: "Submitted. Amount due is now locked in.", Approved: "Marked approved by the owner.", Paid: "Payment recorded.", Draft: "Reopened as a draft." }[to] ?? "Updated.");
}
