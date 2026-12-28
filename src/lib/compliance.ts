export type CompanyDoc = {
  id: string; name: string; category: string; holder_id: string | null; issuer: string | null; number: string | null;
  issued_on: string | null; expires_on: string | null; path: string | null; file_name: string | null; notes: string | null; created_at: string;
  version_no?: number; signature_status?: string; signed_on?: string | null; signed_by?: string | null;
};
export const SIGNATURE_STATUSES = ["Not required", "Awaiting signature", "Signed", "Declined"] as const;
export type CompanyDocVersion = {
  id: string; document_id: string; version_no: number; path: string | null; file_name: string | null; notes: string | null; created_at: string;
};
export const DOC_CATEGORIES = ["License", "Insurance", "Bond", "DIR / prevailing wage", "Certification", "Safety", "Tax / W-9", "Policy", "Handbook", "Other"];

/** Filter and form lists include every category already stored, not only the starter list. */
export function libraryCategories(stored: Iterable<string | null | undefined>) {
  const seen = new Set(DOC_CATEGORIES);
  const extra = [...new Set([...stored].map((c) => (c ?? "").trim()).filter((c) => c && !seen.has(c)))].sort((a, b) => a.localeCompare(b));
  return [...DOC_CATEGORIES, ...extra];
}
/** Days until expiry in Pacific time (negative = expired), or null when there is no expiry. */
export function daysLeft(expires: string | null) {
  if (!expires) return null;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
  return Math.round((Date.parse(expires + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 864e5);
}
export function expiryLabel(d: number | null) {
  if (d == null) return { text: "No expiry", tone: "text-mut" };
  if (d < 0) return { text: `Expired ${-d} day${d === -1 ? "" : "s"} ago`, tone: "text-bronze font-semibold" };
  if (d === 0) return { text: "Expires today", tone: "text-bronze font-semibold" };
  if (d <= 30) return { text: `Expires in ${d} days`, tone: "text-bronze" };
  if (d <= 60) return { text: `Expires in ${d} days`, tone: "text-bronze-deep" };
  return { text: "Current", tone: "text-ok" };
}

/** DIR display status comes from the expiry date. A stored "Current" never overrides a past date. */
export function dirDisplayStatus(expiresOn: string | null, confirmedRenewalOn?: string | null) {
  const expiry = confirmedRenewalOn || expiresOn;
  const days = daysLeft(expiry);
  if (days == null) return { status: "Expiry not entered", text: "Expiry not entered", tone: "text-mut" };
  if (days < 0) return { status: "Expired", text: `Expired ${-days} day${days === -1 ? "" : "s"} ago`, tone: "text-bronze font-semibold" };
  if (days === 0) return { status: "Expires today", text: "Expires today", tone: "text-bronze font-semibold" };
  if (days <= 60) return { status: "Current", text: `Expires in ${days} days`, tone: "text-bronze" };
  return { status: "Current", text: "Current", tone: "text-ok" };
}
