export type Lead = {
  id: string; first_name: string; last_name: string; email: string; phone: string | null; organization: string | null;
  project_type: string | null; description: string; status: string; priority: string; source: string; location: string | null;
  bid_due: string | null; estimated_value: number | null; assigned_to: string | null; follow_up: string | null;
  bid_id: string | null; created_at: string; updated_at: string;
};
export const LEAD_STATUSES = ["New", "Contacted", "Qualified", "Quoting", "Won", "Lost", "Closed"];
export const OPEN_LEAD = ["New", "Contacted", "Qualified", "Quoting"];
export const PRIORITIES = ["Low", "Normal", "High", "Urgent"];
export const MANUAL_SOURCES = ["Phone", "Email", "Referral", "Plan room", "Other"];
/** Today's date in Pacific time, YYYY-MM-DD. */
export const todayKey = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
