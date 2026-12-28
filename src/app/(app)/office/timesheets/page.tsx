import Link from "next/link";
import { OFFICE, requireRole } from "@/lib/auth";
import { TIMESHEET_HOURS_RESTRICTED, canReviewCrewTime } from "@/lib/crewAccess";
import RestrictedRecords from "@/components/RestrictedRecords";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { dayKey, serverNow, workedMs, type Entry } from "@/lib/time";
import { PAYROLL_ROLES, TIME_APPROVERS, daysOf, isMonday, mondayKey, otSplit, weekRange, type Timesheet } from "@/lib/approvals";
import StatusPill from "@/components/StatusPill";
import Flash from "@/components/Flash";
import HoursDownload from "@/components/HoursDownload";
import RingStat from "@/components/RingStat";
import { approveAll, lockWeek, reopenTimesheet, reviewTimesheet } from "./actions";
import { loadDirectory } from "@/lib/directory";

const csvCell = (v: unknown) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

export default async function OfficeTimesheets({ searchParams }: PageProps<"/office/timesheets">) {
  const sp = await searchParams;
  const { supabase, profile } = await requireRole(OFFICE);
  if (!canReviewCrewTime(profile.role)) {
    return <RestrictedRecords title="Timesheet approvals" detail={TIMESHEET_HOURS_RESTRICTED} />;
  }
  const current = mondayKey(0);
  const week = typeof sp.week === "string" && isMonday(sp.week) && sp.week <= current ? sp.week : mondayKey(1);
  const { from, to } = weekRange(week);
  const [{ data: sheets }, { data: entries }, { data: people }, { count: waiting }] = await Promise.all([
    supabase.from("timesheets").select("*").eq("week_start", week),
    supabase.from("time_entries_effective").select("*").gte("clock_in", from).lt("clock_in", to).order("clock_in"),
    loadDirectory(supabase).then((data) => ({ data })),
    supabase.from("timesheets").select("id", { count: "exact", head: true }).eq("status", "Submitted"),
  ]);
  const days = daysOf(week);
  const now = serverNow();
  const list = ((entries ?? []) as Entry[]).filter((e) => days.includes(dayKey(e.clock_in)));
  const all = (sheets ?? []) as Timesheet[];
  const canApprove = TIME_APPROVERS.includes(profile.role);
  const canLock = PAYROLL_ROLES.includes(profile.role);
  const weekEnded = days[6] < dayKey(new Date());
  const rows = (people ?? [])
    .filter((p) => (p.active && p.role === "employee") || list.some((e) => e.user_id === p.id) || all.some((t) => t.user_id === p.id))
    .map((p) => {
      const mine = list.filter((e) => e.user_id === p.id);
      const perDay = days.map((d) => mine.filter((e) => dayKey(e.clock_in) === d).reduce((t, e) => t + workedMs(e, now), 0) / 36e5);
      const sheet = all.find((t) => t.user_id === p.id) ?? null;
      const jobs = new Map<string, number>();
      mine.forEach((e) => jobs.set(e.job_name ?? "No job", (jobs.get(e.job_name ?? "No job") ?? 0) + workedMs(e, now) / 36e5));
      return { p, perDay, split: otSplit(perDay), total: perDay.reduce((a, b) => a + b, 0), sheet, jobs, open: mine.some((e) => !e.clock_out) };
    });
  const submitted = rows.filter((r) => r.sheet?.status === "Submitted");
  const approvedCount = rows.filter((r) => r.sheet?.status === "Approved").length;
  const paid = rows.filter((r) => r.sheet && ["Approved", "Locked"].includes(r.sheet.status));
  const csv = ["Employee,Trade,Week start,Status,Regular,Overtime 1.5x,Double 2x,Total,Hours by job",
    ...paid.map(({ p, sheet, jobs }) => [p.full_name || p.email, p.trade ?? "", week, sheet!.status, sheet!.regular_hours, sheet!.overtime_hours, sheet!.double_hours,
      (Number(sheet!.regular_hours) + Number(sheet!.overtime_hours) + Number(sheet!.double_hours)).toFixed(2),
      [...jobs].map(([j, h]) => `${j}: ${h.toFixed(2)}`).join("; ")].map(csvCell).join(","))].join("\n");
  const prev = new Date(new Date(week + "T12:00:00Z").getTime() - 7 * 864e5).toISOString().slice(0, 10);
  const next = new Date(new Date(week + "T12:00:00Z").getTime() + 7 * 864e5).toISOString().slice(0, 10);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Field</p><h1 className="h-page mt-1">Timesheet approvals</h1><p className="mt-2 text-mut">Week of {fmtDate(days[0])} to {fmtDate(days[6])} · {waiting ?? 0} waiting across all weeks</p></div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/office/timesheets?week=${prev}`} className="btn">← Previous week</Link>
          {next <= current && <Link href={`/office/timesheets?week=${next}`} className="btn">Next week →</Link>}
          <HoursDownload from={days[0]} to={days[6]} />
          {paid.length > 0 && <a className="btn" download={`rosenex_payroll_${week}.csv`} href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`}>Hours CSV ({paid.length})</a>}
        </div>
      </div>
      <Flash sp={sp} />
      <div className="mt-5 grid gap-3 md:grid-cols-2">
        <RingStat label="Waiting this week" value={String(rows.filter((r) => r.sheet?.status === "Submitted").length)} hint={`${rows.length} people with time or a sheet`} pct={rows.length ? rows.filter((r) => r.sheet?.status === "Submitted").length / rows.length : null} />
        <RingStat label="Approved this week" value={String(rows.filter((r) => r.sheet?.status === "Approved" || r.sheet?.status === "Locked").length)} hint="From stored timesheet status" pct={rows.length ? rows.filter((r) => r.sheet?.status === "Approved" || r.sheet?.status === "Locked").length / rows.length : null} />
      </div>

      <div className="mt-5 flex flex-wrap gap-3">
        {canApprove && submitted.some((r) => r.p.id !== profile.id) && (
          <form action={approveAll}><input type="hidden" name="week" value={week} /><button className="btn-bronze">Approve all submitted ({submitted.filter((r) => r.p.id !== profile.id).length})</button></form>
        )}
        {canLock && approvedCount > 0 && (weekEnded
          ? <form action={lockWeek}><input type="hidden" name="week" value={week} /><button className="btn-ink">Lock payroll for {approvedCount} approved</button></form>
          : <p className="self-center text-[13px] text-mut">Payroll can be locked after Sunday.</p>)}
      </div>

      <div className="table-shell mt-5"><table className="tbl min-w-[900px]">
        <thead><tr><th>Employee</th>{days.map((d) => <th key={d} className="num">{fmtDate(d).replace(/, \d{4}$/, "")}</th>)}<th className="num">Reg</th><th className="num">OT</th><th className="num">DT</th><th>Status</th></tr></thead>
        <tbody>{rows.map(({ p, perDay, split, sheet, open }) => (
          <tr key={p.id}>
            <td className="font-semibold">{p.full_name || p.email}{p.trade && <span className="block text-[13px] font-normal text-mut">{p.trade}</span>}</td>
            {perDay.map((h, i) => <td key={i} className={`num ${h > 8 ? "font-semibold text-bronze" : ""}`}>{h ? h.toFixed(2) : "—"}</td>)}
            <td className="num">{split.regular.toFixed(2)}</td><td className="num">{split.overtime.toFixed(2)}</td><td className="num">{split.double.toFixed(2)}</td>
            <td>{sheet ? <StatusPill status={sheet.status} /> : <span className="pill text-mut">{open ? "On the clock" : "Not submitted"}</span>}</td>
          </tr>
        ))}{!rows.length && <tr><td colSpan={12} className="py-6 text-center text-mut">No staff time this week.</td></tr>}</tbody>
      </table></div>
      <p className="mt-2 text-[13px] text-mut">California rules: over 8 h a day is overtime, over 12 h is double time, regular hours over 40 a week are overtime, and a 7th consecutive day is overtime for the first 8 hours. Hours by job are in the Excel download.</p>

      <h2 className="h-sec mt-10">Review</h2>
      <div className="mt-3 space-y-3">
        {rows.filter((r) => r.sheet && r.sheet.status !== "Draft").map(({ p, sheet, jobs }) => {
          const t = sheet!;
          const mine = t.user_id === profile.id;
          return (
            <div key={t.id} className="card">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <div><b className="text-lg text-ink">{p.full_name || p.email}</b> <StatusPill status={t.status} />
                  <p className="text-[15px]">Regular {t.regular_hours} · OT {t.overtime_hours} · DT {t.double_hours} · submitted {fmtDateTime(t.submitted_at)}</p>
                  <p className="text-[13px] text-mut">{[...jobs].map(([j, h]) => `${j} ${h.toFixed(2)} h`).join(" · ") || "No punches"}</p>
                  {t.employee_note && <p className="mt-1 text-[15px]"><b>Employee note:</b> {t.employee_note}</p>}
                  {t.review_note && <p className="mt-1 text-[15px]"><b>Review note:</b> {t.review_note}</p>}
                </div>
              </div>
              {t.status === "Submitted" && canApprove && !mine && (
                <form action={reviewTimesheet} className="mt-3 flex flex-wrap items-end gap-2">
                  <input type="hidden" name="id" value={t.id} /><input type="hidden" name="week" value={week} />
                  <label className="label min-w-[240px] flex-1">Note (required to send back)<input name="note" maxLength={500} className="input" /></label>
                  <button name="decision" value="approve" className="btn-bronze">Approve</button>
                  <button name="decision" value="reject" className="btn">Send back</button>
                </form>
              )}
              {t.status === "Submitted" && mine && <p className="mt-2 text-[13px] text-mut">Someone else has to approve your own timesheet.</p>}
              {["Submitted", "Approved"].includes(t.status) && profile.role === "admin" && (
                <form action={reopenTimesheet} className="mt-3 flex flex-wrap items-end gap-2">
                  <input type="hidden" name="id" value={t.id} /><input type="hidden" name="week" value={week} />
                  <label className="label min-w-[240px] flex-1">Reopen for corrections: reason<input name="note" maxLength={500} className="input" /></label>
                  <button className="btn">Reopen</button>
                </form>
              )}
            </div>
          );
        })}
        {!rows.some((r) => r.sheet && r.sheet.status !== "Draft") && <p className="text-mut">No timesheets submitted for this week yet.</p>}
      </div>
    </div>
  );
}
