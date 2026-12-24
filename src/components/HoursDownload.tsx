import { isIsoDate } from "@/lib/payPeriods";

export default function HoursDownload({
  from, to, employee, label = "Download Excel",
}: { from: string; to: string; employee?: string; label?: string }) {
  if (!isIsoDate(from) || !isIsoDate(to)) return null;
  const q = new URLSearchParams({ from, to, employee: employee ?? "all" });
  return <a className="btn-ink" href={`/api/reports/timesheets.xlsx?${q.toString()}`}>{label}</a>;
}
