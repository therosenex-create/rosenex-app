"use server";
import { revalidatePath } from "next/cache";
import { FINANCE, requireRole } from "@/lib/auth";
import { back } from "@/lib/flash";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const n = (f: FormData, k: string) => {
  const v = Number(s(f, k));
  return Number.isFinite(v) ? v : NaN;
};

export async function saveVendor(form: FormData) {
  const { supabase } = await requireRole(FINANCE);
  const name = s(form, "name");
  if (!name) back("/office/accounting?tab=vendors", "error", "Enter the vendor name.");
  const { error } = await supabase.from("vendors").insert({
    name, email: s(form, "email") || null, phone: s(form, "phone") || null, notes: s(form, "notes") || null,
    source_system: s(form, "source_system") || null, source_id: s(form, "source_id") || null,
  });
  if (error) back("/office/accounting?tab=vendors", "error", error.message);
  revalidatePath("/office/accounting");
  back("/office/accounting?tab=vendors", "ok", "Vendor saved.");
}

export async function saveAccount(form: FormData) {
  const { supabase } = await requireRole(FINANCE);
  const name = s(form, "name");
  if (!name) back("/office/accounting?tab=accounts", "error", "Enter the account name.");
  const { error } = await supabase.from("chart_of_accounts").insert({
    name, account_number: s(form, "account_number") || null, account_type: s(form, "account_type"),
    detail_type: s(form, "detail_type") || null, source_system: s(form, "source_system") || null, source_id: s(form, "source_id") || null,
  });
  if (error) back("/office/accounting?tab=accounts", "error", error.message);
  revalidatePath("/office/accounting");
  back("/office/accounting?tab=accounts", "ok", "Account saved.");
}

export async function saveTransaction(form: FormData) {
  const { supabase } = await requireRole(FINANCE);
  const amount = n(form, "amount");
  if (!s(form, "txn_date") || !Number.isFinite(amount)) back("/office/accounting?tab=ledger", "error", "Enter the date and amount.");
  const { error } = await supabase.from("financial_transactions").insert({
    txn_type: s(form, "txn_type"), txn_date: s(form, "txn_date"), amount,
    memo: s(form, "memo") || null, account_id: s(form, "account_id") || null,
    vendor_id: s(form, "vendor_id") || null, project_id: s(form, "project_id") || null,
    employee_id: s(form, "employee_id") || null, check_number: s(form, "check_number") || null,
    source_system: s(form, "source_system") || null, source_id: s(form, "source_id") || null,
  });
  if (error) back("/office/accounting?tab=ledger", "error", error.message);
  revalidatePath("/office/accounting");
  back("/office/accounting?tab=ledger", "ok", "Transaction saved.");
}

export async function saveBill(form: FormData) {
  const { supabase } = await requireRole(FINANCE);
  const amount = n(form, "amount");
  if (!s(form, "vendor_id") || !s(form, "bill_date") || !Number.isFinite(amount)) {
    back("/office/accounting?tab=bills", "error", "Enter the vendor, date, and amount.");
  }
  const { error } = await supabase.from("vendor_bills").insert({
    vendor_id: s(form, "vendor_id"), project_id: s(form, "project_id") || null,
    bill_date: s(form, "bill_date"), due_date: s(form, "due_date") || null,
    invoice_no: s(form, "invoice_no") || null, amount, balance: n(form, "balance") || amount,
    status: s(form, "status") || "Open", memo: s(form, "memo") || null,
    source_system: s(form, "source_system") || null, source_id: s(form, "source_id") || null,
  });
  if (error) back("/office/accounting?tab=bills", "error", error.message);
  revalidatePath("/office/accounting");
  back("/office/accounting?tab=bills", "ok", "Bill saved.");
}

export async function saveReport(form: FormData) {
  const { supabase } = await requireRole(FINANCE);
  if (!s(form, "report_type")) back("/office/accounting?tab=reports", "error", "Choose the report type.");
  let snapshot: Record<string, unknown> = {};
  const raw = s(form, "snapshot");
  if (raw) {
    try { snapshot = JSON.parse(raw) as Record<string, unknown>; }
    catch { back("/office/accounting?tab=reports", "error", "The snapshot must be JSON."); }
  }
  const { error } = await supabase.from("financial_reports").insert({
    report_type: s(form, "report_type"), period_start: s(form, "period_start") || null,
    period_end: s(form, "period_end") || null, as_of: s(form, "as_of") || null, snapshot,
    source_system: s(form, "source_system") || null, source_id: s(form, "source_id") || null,
  });
  if (error) back("/office/accounting?tab=reports", "error", error.message);
  revalidatePath("/office/accounting");
  back("/office/accounting?tab=reports", "ok", "Report snapshot saved.");
}
