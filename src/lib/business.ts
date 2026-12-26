/** Shared labels and row types for the office business-data modules. */

export const FINANCE_ROLES = ["finance", "executive", "admin"] as const;

export const ACCOUNT_TYPES = [
  "Asset", "Liability", "Equity", "Income", "Cost of Goods Sold", "Expense", "Other Income", "Other Expense",
] as const;
export const TXN_TYPES = [
  "Expense", "Deposit", "Transfer", "Check", "Journal Entry", "Tax Payment",
  "Credit Card Credit", "Credit Card Payment", "Payment", "Invoice", "Sales Receipt",
  "Payroll Check", "Payroll Adjustment", "Bill Payment", "Other",
] as const;
export const BILL_STATUSES = ["Open", "Partial", "Paid", "Void"] as const;
export const REPORT_TYPES = ["P&L", "Balance Sheet", "A/R aging", "A/P aging"] as const;
export const PAYMENT_KINDS = ["Vendor payment", "Employee payment", "Receipt", "Transfer", "Other"] as const;
export const PAYMENT_METHODS = ["Check", "ACH", "Card", "Cash", "Other"] as const;
export const DIR_REG_STATUSES = ["Current", "Expired", "Pending", "Cancelled"] as const;
export const ECPR_STATUSES = ["Draft", "Submitted", "Accepted", "Rejected", "Amended"] as const;
export const CASE_STATUSES = ["Open", "Notice received", "Response filed", "Hearing", "Closed", "Settled"] as const;
export const CASE_AGENCIES = ["DLSE", "Labor Commissioner", "DIR", "Other"] as const;
export const INCIDENT_TYPES = ["Injury", "Illness", "Near miss", "Property damage", "Vehicle", "Other"] as const;
export const INCIDENT_SEVERITY = ["First aid", "Recordable", "Lost time", "Fatality", "Near miss"] as const;
export const INCIDENT_STATUSES = ["Open", "Investigating", "Closed"] as const;
export const INSPECTION_TYPES = ["Jobsite", "Equipment", "Vehicle", "Cal/OSHA", "Insurance", "Other"] as const;
export const INSPECTION_RESULTS = ["Pass", "Fail", "Conditional", "Follow-up"] as const;
export const ARCHIVE_FORM_TYPES = ["Job hazard analysis", "Incident", "Near miss", "Equipment inspection", "Other"] as const;

export type Vendor = {
  id: string; name: string; email: string | null; phone: string | null; notes: string | null; active: boolean;
};
export type Account = {
  id: string; account_number: string | null; name: string; account_type: string; detail_type: string | null;
  parent_id: string | null; active: boolean;
};
export type LedgerTxn = {
  id: string; txn_type: string; txn_date: string; amount: number; memo: string | null;
  account_id: string | null; split_account_id: string | null; vendor_id: string | null;
  project_id: string | null; employee_id: string | null; check_number: string | null;
  source_system: string | null; source_id: string | null;
};
export type VendorBill = {
  id: string; vendor_id: string; project_id: string | null; bill_date: string; due_date: string | null;
  invoice_no: string | null; amount: number; balance: number; status: string; memo: string | null;
  notes?: string | null; storage_path: string | null; file_name: string | null;
};
export type FinancialReport = {
  id: string; report_type: string; period_start: string | null; period_end: string | null; as_of: string | null;
  snapshot: Record<string, unknown>; storage_path: string | null; file_name: string | null; created_at: string;
  source_system: string | null; source_id: string | null; notes?: string | null; memo?: string | null; description?: string | null;
};
export type Payment = {
  id: string; payment_kind: string; direction: string; paid_on: string; amount: number; method: string;
  reference: string | null; memo: string | null; notes?: string | null; vendor_id: string | null; employee_id: string | null;
  project_id: string | null; storage_path: string | null; file_name: string | null;
};
export type DirRegistration = {
  id: string; registration_no: string; legal_name: string | null; issued_on: string | null; expires_on: string | null;
  status: string; notes: string | null; storage_path: string | null; file_name: string | null;
  confirmed_renewal_on?: string | null; confirmation_source?: string | null;
};
export type EcprSubmission = {
  id: string; project_id: string; week_ending: string; status: string; confirmation_ref: string | null;
  filing_ref: string | null; submitted_at: string | null; notes: string | null;
  storage_path: string | null; file_name: string | null;
};
export type DirCase = {
  id: string; case_number: string; agency: string; project_id: string | null; status: string;
  notice_date: string | null; response_due: string | null; response_date: string | null; summary: string | null;
  storage_path: string | null; file_name: string | null;
};
export type SafetyIncident = {
  id: string; project_id: string | null; employee_id: string | null; incident_date: string;
  incident_type: string; severity: string; description: string; corrective_action: string | null; status: string;
  storage_path: string | null; file_name: string | null;
};
export type SafetyTraining = {
  id: string; employee_id: string; course: string; provider: string | null; completed_on: string;
  expires_on: string | null; notes: string | null; storage_path: string | null; file_name: string | null;
};
export type SafetyInspection = {
  id: string; project_id: string | null; inspection_date: string; inspector: string | null;
  inspection_type: string; result: string; findings: string | null; notes?: string | null; description?: string | null;
  storage_path: string | null; file_name: string | null;
};
export type SafetyArchive = {
  id: string; project_id: string | null; form_type: string; form_date: string | null; description: string | null;
  storage_path: string; file_name: string;
};

export function moneyValue(v: unknown) {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function matchesQuery(q: string, ...parts: Array<string | null | undefined>) {
  if (!q) return true;
  return parts.join(" ").toLowerCase().includes(q);
}
