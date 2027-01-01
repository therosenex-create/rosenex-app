import Link from "next/link";
import { OFFICE, requireRole, isAssignableStaff } from "@/lib/auth";
import { CREW_TIME_RESTRICTED, canCorrectPunches, canReviewCrewTime } from "@/lib/crewAccess";
import RestrictedRecords from "@/components/RestrictedRecords";
import { fmtDate, fmtTime } from "@/lib/format";
import { serverNow, dayKey, isoToPacificInput, weekDays, weekStart, workedMs, type Entry } from "@/lib/time";
import { addPunch, adminEditEntry, decideCorrection, excludePunch, restorePunchHours } from "../actions";
import { loadDirectory, loadExcludedPunchIds } from "@/lib/directory";
import { ADMIN_CLOSED_LABEL, administratorClosed } from "@/lib/adminClose";
import Flash from "@/components/Flash";
import HoursDownload from "@/components/HoursDownload";

export default async function CrewTime({ searchParams }: PageProps<"/office/time">) {
  const sp = await searchParams;
  const back = Math.max(0, Number(sp.w ?? 0) || 0);
  const { supabase, profile } = await requireRole(OFFICE);
  if (!canReviewCrewTime(profile.role)) {
    return <RestrictedRecords title="Crew time" detail={CREW_TIME_RESTRICTED} />;
  }
  const canEdit = canCorrectPunches(profile.role);
  const canExclude = profile.role === "admin";
  const ws = weekStart(back);
  const we = new Date(ws.getTime() + 7 * 864e5);
  const [{ data: entries }, { data: people }, { data: jobs }, { data: corrections }] = await Promise.all([
    supabase.from("time_entries").select("*").gte("clock_in", ws.toISOString()).lt("clock_in", we.toISOString()).order("clock_in"),
    loadDirectory(supabase).then((data) => ({ data })),
    supabase.rpc("clock_jobs"),
    supabase.from("time_corrections").select("id, user_id, kind, reason, status, created_at, requested_break_minutes").eq("status", "Pending").order("created_at"),
  ]);
  type Punch = Entry & { voided_at?: string | null; void_reason?: string | null; replaces_entry_id?: string | null; source?: string | null; admin_closed_at?: string | null; admin_closed?: boolean };
  const excluded = await loadExcludedPunchIds(supabase);
  const punchIds = ((entries ?? []) as Punch[]).map((e) => e.id);
  const audit = punchIds.length && profile.role === "admin"
    ? await supabase.from("audit_log").select("row_id, actor_id, action, changes").eq("table_name", "time_entries").eq("action", "update").in("row_id", punchIds)
    : { data: [] };
  const closes = (audit.data ?? []) as { row_id: string | null; actor_id: string | null; action: string; changes: Record<string, unknown> | null }[];
  const all = ((entries ?? []) as Punch[]).map((e) => ({ ...e, excluded_from_hours: excluded.has(e.id), admin_closed: administratorClosed(e, closes) }));
  // Voided and excluded punches stay on screen for the record but never count toward hours.
  const list = all.filter((e) => !e.voided_at && !e.excluded_from_hours);
  const days = weekDays(ws);
  const now = serverNow();
  const assignable = (people ?? []).filter(isAssignableStaff);
  const staff = assignable.filter((p) => p.role === "employee" || list.some((e) => e.user_id === p.id));
  const name = (id: string) => { const p = people?.find((x) => x.id === id); return p?.full_name || p?.email || "Unknown"; };
  const grid = staff.map((p) => {
    const mine = list.filter((e) => e.user_id === p.id);
    const perDay = days.map((d) => mine.filter((e) => dayKey(e.clock_in) === d).reduce((t, e) => t + workedMs(e, now), 0) / 36e5);
    return { p, perDay, total: perDay.reduce((a, b) => a + b, 0) };
  });
  const csv = ["Employee,Date,Job,Clock in,Clock out,Break min,Hours,Note,In lat,In lng",
    ...list.map((e) => [name(e.user_id), dayKey(e.clock_in), e.job_name ?? "", fmtTime(e.clock_in), e.clock_out ? fmtTime(e.clock_out) : "open", e.break_minutes, (workedMs(e, now) / 36e5).toFixed(2), (e.note ?? "").replace(/[\r\n]+/g, " "), e.in_lat ?? "", e.in_lng ?? ""]
      .map((v) => (/[",]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v)).join(","))].join("\n");

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Field</p><h1 className="h-page mt-1">Crew time</h1><p className="mt-2 text-mut">Week of {fmtDate(days[0])} to {fmtDate(days[6])} (Pacific time)</p></div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/office/time?w=${back + 1}`} className="btn">← Previous week</Link>
          {back > 0 && <Link href={`/office/time?w=${back - 1}`} className="btn">Next week →</Link>}
          <HoursDownload from={days[0]} to={days[6]} />
          <a className="btn" download={`rosenex_time_${days[0]}.csv`} href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`}>Export CSV</a>
        </div>
      </div>
      <Flash sp={sp} />
      <div className="table-shell mt-5"><table className="tbl min-w-[760px]">
        <thead><tr><th>Employee</th>{days.map((d) => <th key={d} className="num">{fmtDate(d).replace(/, \d{4}$/, "")}</th>)}<th className="num">Total</th></tr></thead>
        <tbody>{grid.map(({ p, perDay, total }) => (
          <tr key={p.id}><td className="font-semibold">{p.full_name || p.email}</td>{perDay.map((h, i) => <td key={i} className={`num ${h > 8 ? "font-semibold text-bronze" : ""}`}>{h ? h.toFixed(2) : "—"}</td>)}<td className={`num font-bold ${total > 40 ? "text-bronze" : ""}`}>{total.toFixed(2)}</td></tr>
        ))}{!grid.length && <tr><td colSpan={9} className="py-6 text-center text-mut">No field employees yet. Invite them from People.</td></tr>}</tbody>
      </table></div>
      <p className="mt-2 text-[13px] text-mut">Orange marks days over 8 hours and weeks over 40 hours (California daily and weekly overtime).</p>

      <h2 className="h-sec mt-10">Punch corrections waiting</h2>
      <div className="mt-3 space-y-2">{(corrections ?? []).map((c) => (
        <form key={c.id} action={decideCorrection} className="card flex flex-wrap items-end gap-3">
          <input type="hidden" name="id" value={c.id} /><input type="hidden" name="w" value={back} />
          <div className="min-w-[220px]"><b>{name(c.user_id)}</b><div className="text-[13px] text-mut">{c.kind} · {c.reason}{c.requested_break_minutes != null ? ` · ${c.requested_break_minutes} min break` : ""}</div></div>
          <input name="note" placeholder="Note" className="input min-w-[180px]" />
          <button name="approve" value="yes" className="btn-ink">Approve</button>
          <button name="approve" value="no" className="btn">Decline</button>
        </form>
      ))}{!corrections?.length && <p className="text-mut">No correction requests.</p>}</div>
      <p className="mt-2 text-[13px] text-mut">Approving adds a replacement punch. The original stays in the audit history and is marked void.</p>

      <h2 className="h-sec mt-10">Punches</h2>
      {!canEdit && <p className="mt-1 text-[13px] text-mut">Only an administrator can correct punches.</p>}
      {canEdit && (
        <details className="card mt-3">
          <summary className="cursor-pointer font-semibold text-ink">Add a missing punch</summary>
          <form action={addPunch} className="mt-3 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_1.2fr_1fr_1fr_90px_1fr_auto]">
            <input type="hidden" name="w" value={back} />
            <label className="label">Employee<select name="user_id" className="input" required defaultValue=""><option value="" disabled>Choose</option>{assignable.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}</select></label>
            <label className="label">Job<select name="job_id" className="input" defaultValue=""><option value="">No job</option>{(jobs ?? []).map((j: { id: string; name: string }) => <option key={j.id} value={j.id}>{j.name}</option>)}</select></label>
            <label className="label">In<input type="datetime-local" name="clock_in" className="input" required /></label>
            <label className="label">Out<input type="datetime-local" name="clock_out" className="input" required /></label>
            <label className="label">Break min<input name="break_minutes" inputMode="numeric" className="input" defaultValue="30" /></label>
            <label className="label">Reason<input name="note" maxLength={300} className="input" placeholder="Forgot to clock in" /></label>
            <label className="label">In latitude<input name="in_lat" inputMode="decimal" className="input" /></label>
            <label className="label">In longitude<input name="in_lng" inputMode="decimal" className="input" /></label>
            <label className="label">Out latitude<input name="out_lat" inputMode="decimal" className="input" /></label>
            <label className="label">Out longitude<input name="out_lng" inputMode="decimal" className="input" /></label>
            <p className="text-[13px] text-mut sm:col-span-2 lg:col-span-full">A location typed here was entered by an administrator. It is stored for review and is not marked GPS-verified.</p>
            <button className="btn-ink">Add</button>
          </form>
        </details>
      )}
      <div className="mt-3 space-y-2">{all.map((e) => e.voided_at ? (
        <div key={e.id} className="card grid items-center gap-3 p-3 opacity-70 md:grid-cols-[1.2fr_1fr_1fr_1fr_auto]">
          <div><b>{name(e.user_id)}</b><div className="text-[13px] text-mut">{e.job_name ?? "No job"}{e.note ? ` · ${e.note}` : ""}</div></div>
          <div className="text-[15px] line-through">{fmtTime(e.clock_in)}</div>
          <div className="text-[15px] line-through">{e.clock_out ? fmtTime(e.clock_out) : "open"}</div>
          <div className="text-[13px] text-mut">{e.void_reason ?? "Replaced by a correction"}</div>
          <span className="pill">Void</span>
        </div>
      ) : (
        <div key={e.id} className="card space-y-3 overflow-visible p-3">
          <form action={adminEditEntry} className="grid items-end gap-3 md:grid-cols-2 xl:grid-cols-[1.2fr_1fr_1fr_1fr_90px_80px_minmax(180px,auto)]">
            <input type="hidden" name="id" value={e.id} /><input type="hidden" name="w" value={back} />
            <div><b>{name(e.user_id)}</b><div className="text-[13px] text-mut">{e.job_name ?? "No job"}{e.source ? ` · ${e.source}` : ""}{e.note ? ` · ${e.note}` : ""}</div>
              {e.admin_closed ? <div className="text-[13px] font-semibold text-bronze-deep">{ADMIN_CLOSED_LABEL}</div> : null}
              {e.in_lat != null && e.in_lng != null && <a className="text-[13px] text-bronze-deep underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${e.in_lat},${e.in_lng}`}>Clock-in location</a>}</div>
            <label className="label">In<input type="datetime-local" name="clock_in" defaultValue={isoToPacificInput(e.clock_in)} className="input" disabled={!canEdit} /></label>
            <label className="label">Out<input type="datetime-local" name="clock_out" defaultValue={isoToPacificInput(e.clock_out)} className="input" disabled={!canEdit} /></label>
            <div className="text-[15px]">{e.clock_out ? "" : <span className="pill text-ok">On the clock</span>}</div>
            <label className="label">Break min<input name="break_minutes" defaultValue={e.break_minutes} inputMode="numeric" className="input" disabled={!canEdit} /></label>
            <div className="num pb-3 font-semibold">{(workedMs(e, now) / 36e5).toFixed(2)} h</div>
            {canEdit ? <span className="grid gap-2"><input name="reason" required minLength={3} maxLength={300} placeholder="Reason for correction" className="input min-h-9" /><button className="btn">Correct punch</button></span> : <span />}
          </form>
          {e.replaces_entry_id && <div className="text-[13px] text-mut">Replacement punch from a correction. The original is kept, marked void.</div>}
          {e.excluded_from_hours && <div className="text-[13px] font-semibold text-bronze">Excluded from payroll hours. The original punch is preserved.</div>}
          {canExclude && !e.excluded_from_hours && (
            <form action={excludePunch} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={e.id} /><input type="hidden" name="w" value={back} />
              <label className="label min-w-[220px] flex-1">Exclude from hours<input name="reason" required minLength={3} maxLength={500} className="input" placeholder="Test punch, not working time" /></label>
              <button className="btn shrink-0">Exclude from hours</button>
            </form>
          )}
          {canExclude && e.excluded_from_hours && (
            <form action={restorePunchHours} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={e.id} /><input type="hidden" name="w" value={back} />
              <label className="label min-w-[220px] flex-1">Restore to hours<input name="reason" className="input" placeholder="Reason" /></label>
              <button className="btn shrink-0">Restore</button>
            </form>
          )}
        </div>
      ))}{!all.length && <p className="text-mut">No punches this week.</p>}</div>
    </div>
  );
}
