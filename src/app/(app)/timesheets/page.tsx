import Link from "next/link";
import { STAFF, requireRole } from "@/lib/auth";
import { fmtDate, fmtDateTime, fmtTime } from "@/lib/format";
import { dayKey, serverNow, unpaidMinutes, workedMs, type Entry } from "@/lib/time";
import { daysOf, isMonday, mondayKey, otSplit, weekRange, type Timesheet } from "@/lib/approvals";
import StatusPill from "@/components/StatusPill";
import Flash from "@/components/Flash";
import HoursDownload from "@/components/HoursDownload";
import { submitTimesheet } from "./actions";

export default async function Timesheets({ searchParams }: PageProps<"/timesheets">) {
  const sp = await searchParams;
  const { supabase, profile } = await requireRole(STAFF, { skipMfa: true });
  const current = mondayKey(0);
  const week = typeof sp.week === "string" && isMonday(sp.week) && sp.week <= current ? sp.week : current;
  const recent = Array.from({ length: 8 }, (_, i) => mondayKey(i));
  const { from, to } = weekRange(week);
  const [{ data: sheets }, { data: entries }] = await Promise.all([
    supabase.from("timesheets").select("*").eq("user_id", profile.id).gte("week_start", recent[7]).order("week_start", { ascending: false }),
    supabase.from("time_entries_effective").select("*").eq("user_id", profile.id).gte("clock_in", from).lt("clock_in", to).order("clock_in"),
  ]);
  const days = daysOf(week);
  const now = serverNow();
  const list = ((entries ?? []) as Entry[]).filter((e) => days.includes(dayKey(e.clock_in)));
  const perDay = days.map((d) => list.filter((e) => dayKey(e.clock_in) === d).reduce((t, e) => t + workedMs(e, now), 0) / 36e5);
  const split = otSplit(perDay);
  const total = perDay.reduce((a, b) => a + b, 0);
  const sheet = ((sheets ?? []) as Timesheet[]).find((s) => s.week_start === week) ?? null;
  const status = sheet?.status ?? "Draft";
  const open = list.some((e) => !e.clock_out);
  const canSubmit = ["Draft", "Rejected"].includes(status) && total > 0 && !open;

  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Crew</p>
      <h1 className="h-page mt-1">My timesheets</h1>
      <p className="mt-2 text-mut">Check your hours, then submit each week for approval. Weeks run Monday to Sunday.</p>
      <Flash sp={sp} />
      <div className="mt-5 flex flex-wrap gap-2">{recent.map((w) => {
        const s = (sheets as Timesheet[] | null)?.find((x) => x.week_start === w);
        return <Link key={w} href={`/timesheets?week=${w}`} className={`tab ${w === week ? "tab-on" : ""}`}>{fmtDate(w).replace(/, \d{4}$/, "")}{s ? ` · ${s.status}` : ""}</Link>;
      })}</div>

      <section className="card mt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="h-sec">Week of {fmtDate(week)}</h2>
          <StatusPill status={status} />
        </div>
        <div className="mt-4 overflow-x-auto"><table className="tbl min-w-[640px]">
          <thead><tr>{days.map((d) => <th key={d} className="num">{fmtDate(d).replace(/, \d{4}$/, "")}</th>)}<th className="num">Total</th></tr></thead>
          <tbody><tr>{perDay.map((h, i) => <td key={i} className={`num ${h > 8 ? "font-semibold text-bronze" : ""}`}>{h ? h.toFixed(2) : "—"}</td>)}<td className="num font-bold">{total.toFixed(2)}</td></tr></tbody>
        </table></div>
        <p className="mt-3 text-[15px]">Regular <b>{split.regular.toFixed(2)}</b> · Overtime (1.5x) <b>{split.overtime.toFixed(2)}</b> · Double time <b>{split.double.toFixed(2)}</b></p>
        <div className="mt-3"><HoursDownload from={days[0]} to={days[6]} employee={profile.id} label="Download my Excel" /></div>
        {sheet?.review_note && <p className={`mt-3 rounded-lg border px-3 py-2 ${status === "Approved" ? "border-ok/40 text-ok" : "border-bronze/40 text-bronze"}`}><b>Note from office:</b> {sheet.review_note}</p>}
        {sheet?.submitted_at && <p className="mt-2 text-[13px] text-mut">Submitted {fmtDateTime(sheet.submitted_at)}{sheet.reviewed_at ? ` · reviewed ${fmtDateTime(sheet.reviewed_at)}` : ""}{sheet.locked_at ? ` · payroll locked ${fmtDateTime(sheet.locked_at)}` : ""}</p>}

        {canSubmit ? (
          <form action={submitTimesheet} className="mt-4 flex flex-wrap items-end gap-3">
            <input type="hidden" name="week" value={week} />
            <label className="label min-w-[260px] flex-1">Note for your supervisor (optional)<input name="note" maxLength={500} className="input" placeholder="e.g. Worked Saturday on the school job" /></label>
            <button className="btn-bronze">{status === "Rejected" ? "Resubmit week" : "Submit week for approval"}</button>
          </form>
        ) : (
          <p className="mt-4 text-[15px] text-mut">{open ? "You're still clocked in this week. Clock out before submitting." : total === 0 ? "No hours this week." : status === "Submitted" ? "Waiting for approval. If your time changes, the week goes back to draft and you'll resubmit it." : status === "Approved" ? "Approved. The CEO/administrator locks the week after payroll." : status === "Locked" ? "Paid and locked. Ask the CEO/administrator if something needs correcting." : ""}</p>
        )}
      </section>

      <h2 className="h-sec mt-8">Punches</h2>
      <div className="mt-3 overflow-x-auto"><table className="tbl min-w-[560px]">
        <thead><tr><th>Date</th><th>Job</th><th>In</th><th>Out</th><th className="num">Unpaid</th><th className="num">Hours</th></tr></thead>
        <tbody>{list.map((e) => (
          <tr key={e.id}><td className="whitespace-nowrap">{fmtDate(dayKey(e.clock_in))}</td><td>{e.job_name ?? "—"}</td><td>{fmtTime(e.clock_in)}</td><td>{e.clock_out ? fmtTime(e.clock_out) : "open"}</td><td className="num">{unpaidMinutes(e)}m{e.meal_minutes ? ` · ${e.meal_minutes}m meal` : ""}</td><td className="num">{(workedMs(e, now) / 36e5).toFixed(2)}</td></tr>
        ))}{!list.length && <tr><td colSpan={6} className="py-6 text-center text-mut">No punches this week.</td></tr>}</tbody>
      </table></div>
      <p className="mt-2 text-[13px] text-mut">Missing or wrong punch? <Link href="/crew/correction" className="font-semibold text-bronze-deep underline">Report it</Link> before you submit. Hours include confirmed meal deductions and the California 7th-day rule.</p>
    </div>
  );
}
