"use server";
import { revalidatePath } from "next/cache";
import { FINANCE, requireRole } from "@/lib/auth";
import { back } from "@/lib/flash";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function savePayment(form: FormData) {
  const { supabase } = await requireRole(FINANCE);
  const kind = s(form, "payment_kind");
  const amount = Number(s(form, "amount"));
  const tab = kind === "Employee payment" ? "employees" : kind === "Receipt" ? "receipts" : "vendors";
  if (!kind || !s(form, "paid_on") || !Number.isFinite(amount)) {
    back(`/office/payments?tab=${tab}`, "error", "Enter the kind, date, and amount.");
  }
  const direction = kind === "Receipt" ? "In" : (s(form, "direction") || "Out");
  const { error } = await supabase.from("payments").insert({
    payment_kind: kind, direction, paid_on: s(form, "paid_on"), amount,
    method: s(form, "method") || "Check", reference: s(form, "reference") || null, memo: s(form, "memo") || null,
    vendor_id: s(form, "vendor_id") || null, employee_id: s(form, "employee_id") || null,
    project_id: s(form, "project_id") || null,
    source_system: s(form, "source_system") || null, source_id: s(form, "source_id") || null,
  });
  if (error) back(`/office/payments?tab=${tab}`, "error", error.message);
  revalidatePath("/office/payments");
  back(`/office/payments?tab=${tab}`, "ok", "Payment saved. QuickBooks Online Payroll remains the payroll record; this row does not calculate pay.");
}
