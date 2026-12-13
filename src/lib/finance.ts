export type SovItem = { id: string; project_id: string; line_no: number; description: string; scheduled_value: number };
export type ChangeOrder = {
  id: string; project_id: string; co_no: number; title: string; description: string | null; amount: number; days_added: number;
  status: "Draft" | "Pending" | "Approved" | "Rejected"; approval_id: string | null; created_at: string;
};
export type PayApp = {
  id: string; project_id: string; app_no: number; period_to: string; retention_pct: number; status: "Draft" | "Submitted" | "Approved" | "Paid";
  amount_due: number | null; submitted_at: string | null; approved_at: string | null; paid_amount: number | null; paid_at: string | null;
  payment_ref: string | null; notes: string | null; created_at: string;
};
export type PayAppLine = { id: string; pay_app_id: string; sov_item_id: string | null; change_order_id: string | null; this_period: number; stored_materials: number };
export type PayAppTotals = {
  original_contract: number; change_orders: number; contract_to_date: number; completed_to_date: number; retention: number;
  earned_less_retention: number; previous_certificates: number; current_due: number; balance_to_finish: number;
};
export type JobCost = {
  id: string; project_id: string; cost_date: string; category: string; vendor: string | null; description: string | null;
  amount: number; invoice_no: string | null; created_at: string;
};
export const COST_CATEGORIES = ["Labor", "Material", "Equipment", "Subcontract", "Trucking", "Permits & fees", "Other"];
export const n = (v: unknown) => Number(v ?? 0) || 0;
export const parseMoney = (v: string) => { const x = Number(String(v).replace(/[$,\s]/g, "")); return String(v).trim() && Number.isFinite(x) ? Math.round(x * 100) / 100 : null; };
/** Days between an ISO timestamp/date and today. */
export const ageDays = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
export const AGING_BUCKETS = [["Current (0-30)", 0, 30], ["31-60", 31, 60], ["61-90", 61, 90], ["Over 90", 91, Infinity]] as const;
