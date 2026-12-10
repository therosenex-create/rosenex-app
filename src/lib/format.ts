export const money = (v: number, d = 2) =>
  (v < 0 ? "-" : "") + "$" + Math.abs(v || 0).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

/** Parse a YYYY-MM-DD date as a local date (not UTC). */
export const localDate = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const fmtDate = (s?: string | null) =>
  s ? localDate(s.slice(0, 10)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—";
export const fmtTime = (s?: string | null) =>
  s ? new Date(s).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" }) : "—";
export const fmtDateTime = (s?: string | null) =>
  s ? new Date(s).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" }) : "—";
export const daysTo = (s?: string | null) => {
  if (!s) return null;
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  return Math.round((localDate(s).getTime() - t.getTime()) / 864e5);
};
export const hours = (ms: number) => Math.max(0, ms) / 36e5;
