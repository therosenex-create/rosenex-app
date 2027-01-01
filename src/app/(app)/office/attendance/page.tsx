import Link from "next/link";
import { OFFICE, requireRole, isAssignableStaff } from "@/lib/auth";
import { ATTENDANCE_RESTRICTED, canReviewCrewTime, canReviewJobsitePresence } from "@/lib/crewAccess";
import { accuracyLabel, reviewReason } from "@/lib/geo";
import { RecordBoard, RecordCard } from "@/components/RecordBoard";
import RestrictedRecords from "@/components/RestrictedRecords";
import { fmtDate, fmtDateTime, fmtTime } from "@/lib/format";
import { dayKey, serverNow, weekDays, weekStart, workedMs, type Entry } from "@/lib/time";
import { periodOtSplit } from "@/lib/approvals";
import { defaultPeriod, isIsoDate, type PayPeriodChoice } from "@/lib/payPeriods";
import HoursDownload from "@/components/HoursDownload";
import { Kpi, KpiRow } from "@/components/ui";
import { loadDirectory, loadExcludedPunchIds, markExcluded } from "@/lib/directory";
import { ADMIN_CLOSED_LABEL, administratorClosed } from "@/lib/adminClose";

type Person = { id: string; full_name: string | null; email: string | null; role: string; active: boolean; access_state?: string | null; employment_status?: string | null; employee_no?: string | null };
type Punch = Entry & { meal_status?: string | null; meal_premium?: boolean | null; source?: string | null; out_lat?: number | null; out_lng?: number | null; admin_closed_at?: string | null; admin_closed?: boolean };
type Job = { id: string; name: string; job_no: string | null; geofence_lat?: number | null; geofence_lng?: number | null; geofence_radius_m?: number | null; geofence_label?: string | null };
type PresenceEvent = {
  id: string; entry_id: string; user_id: string; job_id: string | null; job_name: string | null;
  event_kind: string; occurred_at: string; lat: number | null; lng: number | null; accuracy_m: number | null;
  verified: boolean; needs_review: boolean; exception_code: string | null; detail: string | null; distance_m: number | null;
  geofence_label: string | null;
};

export default async function AttendancePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase, profile } = await requireRole(OFFICE);
  if (!canReviewCrewTime(profile.role)) {
    return <RestrictedRecords title="Attendance" detail={ATTENDANCE_RESTRICTED} />;
  }
  const today = dayKey(new Date());
  const week = weekDays(weekStart(0));
  const choicesRpc = await supabase.rpc("list_pay_period_choices");
  const choices = ((choicesRpc.data ?? []) as PayPeriodChoice[]);
  const { data: recentPunches } = await supabase.from("time_entries").select("clock_in").is("voided_at", null).order("clock_in", { ascending: false }).limit(400);
  const punchDays = [...new Set((recentPunches ?? []).map((e) => dayKey(e.clock_in)))];
  const fallback = defaultPeriod(choices, today, punchDays);
  const from = typeof sp.from === "string" && isIsoDate(sp.from) ? sp.from : fallback.period_start;
  const to = typeof sp.to === "string" && isIsoDate(sp.to) ? sp.to : fallback.period_end;
  const periodNote = choices.length
    ? "Periods listed here come from stored pay periods and dates already on QuickBooks payroll batches. Frequency is not hardcoded."
    : "No pay-period calendar is confirmed yet. Choose the dates to review. QuickBooks batch dates will appear here after payroll PDFs are uploaded.";

  const fromIso = new Date(from + "T00:00:00-08:00").toISOString();
  const toIso = new Date(to + "T23:59:59-08:00").toISOString();
  const [{ data: people }, { data: punches }, { data: open }, { data: jobs }, { data: schedules }, { data: corrections }, exceptions] = await Promise.all([
    loadDirectory(supabase).then((data) => ({ data })),
    supabase.from("time_entries").select("*").is("voided_at", null).gte("clock_in", fromIso).lte("clock_in", toIso).order("clock_in"),
    supabase.from("time_entries_effective").select("*").is("clock_out", null),
    supabase.from("jobs").select("id,name,job_no,geofence_lat,geofence_lng,geofence_radius_m,geofence_label").then(async (res) => res.error ? supabase.from("jobs").select("id,name,job_no") : res),
    supabase.from("schedules").select("user_id,work_date,project_id,published_at").eq("work_date", today).not("published_at", "is", null),
    supabase.from("time_corrections").select("id,user_id,kind,status").eq("status", "Pending"),
    supabase.rpc("attendance_exceptions", { p_from: from, p_to: to }),
  ]);

  const staff = ((people ?? []) as Person[]).filter(isAssignableStaff).filter((p) => p.role !== "customer");
  const excluded = await loadExcludedPunchIds(supabase);
  const punchIds = ((punches ?? []) as Punch[]).map((e) => e.id);
  const audit = punchIds.length && profile.role === "admin"
    ? await supabase.from("audit_log").select("row_id, actor_id, action, changes").eq("table_name", "time_entries").eq("action", "update").in("row_id", punchIds)
    : { data: [] };
  const closes = (audit.data ?? []) as { row_id: string | null; actor_id: string | null; action: string; changes: Record<string, unknown> | null }[];
  const list = markExcluded((punches ?? []) as Punch[], excluded).map((e) => ({ ...e, admin_closed: administratorClosed(e, closes) }));
  const openList = (open ?? []) as Punch[];
  const jobMap = new Map(((jobs ?? []) as Job[]).map((j) => [j.id, j]));
  const now = serverNow();
  const name = (id: string) => { const p = staff.find((x) => x.id === id) ?? ((people ?? []) as Person[]).find((x) => x.id === id); return p?.full_name || p?.email || "Unknown"; };
  const todayPunches = list.filter((e) => dayKey(e.clock_in) === today);
  const checkedOutToday = staff.filter((p) => todayPunches.some((e) => e.user_id === p.id && e.clock_out) && !openList.some((e) => e.user_id === p.id));
  const scheduled = new Set(((schedules ?? []) as { user_id: string }[]).map((s) => s.user_id));
  const notYet = staff.filter((p) => scheduled.has(p.id) && !todayPunches.some((e) => e.user_id === p.id) && !openList.some((e) => e.user_id === p.id));
  const todayHours = todayPunches.filter((e) => !e.excluded_from_hours).reduce((t, e) => t + workedMs(e, now), 0) / 36e5;
  const weekHours = list.filter((e) => week.includes(dayKey(e.clock_in)) && !e.excluded_from_hours).reduce((t, e) => t + workedMs(e, now), 0) / 36e5;
  const exceptionRows = (exceptions.data ?? []) as { kind: string; user_id: string; work_date: string; detail: string }[];
  const presenceAllowed = canReviewJobsitePresence(profile.role);
  const presenceQuery = presenceAllowed
    ? await supabase.from("attendance_events").select("*").gte("occurred_at", fromIso).lte("occurred_at", toIso).order("occurred_at", { ascending: false }).limit(200)
    : { data: [], error: null };
  const openIds = openList.map((e) => e.id);
  const openEventsQuery = presenceAllowed && openIds.length
    ? await supabase.from("attendance_events").select("*").in("entry_id", openIds).order("occurred_at", { ascending: false })
    : { data: [], error: null };
  const periodPresence = ((presenceQuery.data ?? []) as PresenceEvent[]);
  const openPresence = ((openEventsQuery.data ?? []) as PresenceEvent[]);
  const presence = [...openPresence, ...periodPresence.filter((ev) => !openPresence.some((openEv) => openEv.id === ev.id))];
  const latestByUser = new Map<string, PresenceEvent>();
  for (const ev of presence) {
    if ((ev.event_kind === "check_in" || ev.event_kind === "check_out") && !latestByUser.has(ev.user_id)) latestByUser.set(ev.user_id, ev);
  }
  const reviewEvents = presence.filter((ev) => ev.needs_review && (ev.event_kind === "check_in" || ev.event_kind === "check_out" || ev.event_kind === "duplicate_event" || ev.event_kind === "location_discrepancy"));
  const reviewEntryIds = [...new Set(presence.map((ev) => ev.entry_id))];
  const replacedQuery = reviewEntryIds.length
    ? await supabase.from("time_entries").select("id, voided_at, void_reason").in("id", reviewEntryIds)
    : { data: [] };
  const replaced = new Map(((replacedQuery.data ?? []) as { id: string; voided_at: string | null; void_reason: string | null }[]).filter((row) => row.voided_at).map((row) => [row.id, row.void_reason || "Replaced by a correction"]));
  const unsetFences = ((jobs ?? []) as Job[]).filter((j) => j.geofence_lat == null || j.geofence_lng == null || j.geofence_radius_m == null);
  const missing = exceptionRows.length ? exceptionRows : list.filter((e) => !e.clock_out && dayKey(e.clock_in) < today).map((e) => ({
    kind: "Missing clock-out", user_id: e.user_id, work_date: dayKey(e.clock_in), detail: "Open punch",
  }));

  const summary = staff.map((p) => {
    const mine = list.filter((e) => e.user_id === p.id);
    const days = [...new Set(mine.map((e) => dayKey(e.clock_in)))].map((date) => ({
      date, hours: mine.filter((e) => dayKey(e.clock_in) === date).reduce((t, e) => t + workedMs(e, now), 0) / 36e5,
    }));
    const split = periodOtSplit(days);
    const total = days.reduce((t, d) => t + d.hours, 0);
    return { p, split, total, premiums: mine.filter((e) => e.meal_premium).length };
  }).filter((r) => r.total > 0);

  const byProject = new Map<string, number>();
  list.forEach((e) => {
    const job = e.job_id ? jobMap.get(e.job_id) : undefined;
    const key = `${job?.job_no ?? "—"} · ${e.job_name ?? job?.name ?? "No job"}`;
    byProject.set(key, (byProject.get(key) ?? 0) + workedMs(e, now) / 36e5);
  });

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Field</p>
          <h1 className="h-page mt-1">Attendance</h1>
          <p className="mt-2 text-mut">Who is checked in, today&apos;s hours, missing punches, and hours by project. Hours only.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <HoursDownload from={from} to={to} />
          <Link href={`/office/attendance/review?from=${from}&to=${to}`} className="btn">Hours review</Link>
        </div>
      </div>

      {choices.length > 0 && (
        <div className="mt-5 flex flex-wrap gap-2">
          {choices.slice(0, 8).map((c) => (
            <Link key={`${c.period_start}|${c.period_end}`} href={`/office/attendance?from=${c.period_start}&to=${c.period_end}`} className={`tab ${c.period_start === from && c.period_end === to ? "tab-on" : ""}`}>
              {fmtDate(c.period_start)} – {fmtDate(c.period_end)}
            </Link>
          ))}
        </div>
      )}
      <form className="card mt-5 grid gap-3 sm:grid-cols-[1fr_1fr_auto]" method="get">
        <label className="label">From<input type="date" name="from" defaultValue={from} className="input" /></label>
        <label className="label">To<input type="date" name="to" defaultValue={to} className="input" /></label>
        <button className="btn self-end">Show period</button>
      </form>
      <p className="mt-2 text-[13px] text-mut">{periodNote}</p>

      <KpiRow>
        <Kpi label="Checked in" value={String(openList.length)} tone="ok" />
        <Kpi label="Checked out today" value={String(checkedOutToday.length)} />
        <Kpi label="Not yet in" value={String(notYet.length)} tone={notYet.length ? "bronze" : undefined} />
        <Kpi label="Today hours" value={todayHours.toFixed(2)} />
        <Kpi label="This week" value={weekHours.toFixed(2)} />
        <Kpi label="Missing records" value={String(missing.length)} tone={missing.length ? "bronze" : undefined} />
      </KpiRow>
      <p className="mt-2 text-[13px] text-mut">{corrections?.length ?? 0} punch correction{(corrections?.length ?? 0) === 1 ? "" : "s"} waiting. Approve them on Crew time.</p>

      {presenceAllowed ? (
        <>
          <h2 className="h-sec mt-8">Jobsite presence</h2>
          <p className="mt-2 max-w-2xl text-[14px] text-mut">Latest check-in or check-out location only. This is not continuous tracking. A project with no approved boundary is flagged for review and is not marked verified.</p>
          {presenceQuery.error ? <p className="mt-3 text-mut">Jobsite presence records are not available until the staging attendance migration is applied.</p> : (
            <>
              <KpiRow>
                <Kpi label="Needs review" value={String(reviewEvents.length)} tone={reviewEvents.length ? "bronze" : undefined} />
                <Kpi label="Verified events" value={String(presence.filter((e) => e.verified).length)} tone="ok" />
                <Kpi label="Geofence not set" value={String(unsetFences.length)} tone={unsetFences.length ? "bronze" : undefined} />
              </KpiRow>
              <RecordBoard empty="No attendance location events in this period.">
                {staff.filter((p) => openList.some((e) => e.user_id === p.id) || latestByUser.has(p.id)).map((p) => {
                  const openShift = openList.find((e) => e.user_id === p.id);
                  const last = latestByUser.get(p.id);
                  const job = (openShift?.job_id ? jobMap.get(openShift.job_id) : last?.job_id ? jobMap.get(last.job_id) : undefined) as Job | undefined;
                  const fence = job && job.geofence_lat != null && job.geofence_radius_m != null ? (job.geofence_label || "Approved boundary") : "Geofence not set";
                  return (
                    <RecordCard key={p.id} title={p.full_name || p.email || "Unknown"} meta={openShift ? `Checked in · ${openShift.job_name ?? "No job"}` : "Checked out"} aside={last?.verified ? "Verified" : last ? "Needs review" : "No location event"}>
                      <p>{fence}{last?.distance_m != null ? ` · ${Math.round(Number(last.distance_m))} m from boundary center` : ""}</p>
                      <p className="mt-1 text-mut">{last ? `${last.event_kind === "check_out" ? "Check-out" : "Check-in"} · ${fmtDateTime(last.occurred_at)}${last.lat != null && last.lng != null ? ` · ${last.lat.toFixed(5)}, ${last.lng.toFixed(5)}` : " · no coordinates"} · ${accuracyLabel(last.accuracy_m)}` : "No attendance location recorded yet."}</p>
                      {last ? <p className="mt-1 text-bronze-deep">{reviewReason(last)}</p> : null}
                      {last && replaced.has(last.entry_id) ? <p className="mt-1 text-[13px] font-semibold text-bronze-deep">Replaced by a correction. The original attendance record stays.</p> : null}
                    </RecordCard>
                  );
                })}
              </RecordBoard>
              <h2 className="h-sec mt-8">Location exceptions</h2>
              {reviewEvents.length ? (
                <div className="mt-3 space-y-3">
                  {[...reviewEvents.reduce((groups, ev) => {
                    const reason = reviewReason(ev);
                    groups.set(reason, [...(groups.get(reason) ?? []), ev]);
                    return groups;
                  }, new Map<string, PresenceEvent[]>())].map(([reason, events]) => (
                    <details key={reason} className="card group" open>
                      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <h3 className="font-display text-[18px] font-medium text-ink">{reason}</h3>
                          <span className="inline-flex items-center gap-2 text-[13px] tabular-nums text-mut">
                            {events.length} record{events.length === 1 ? "" : "s"}
                            <span className="rounded-full border border-line px-2 py-0.5 text-[12px] font-medium text-ink group-open:hidden">Show records</span>
                            <span className="hidden rounded-full border border-line px-2 py-0.5 text-[12px] font-medium text-ink group-open:inline">Hide records</span>
                          </span>
                        </div>
                      </summary>
                      <ul className="mt-3 divide-y divide-line">
                        {events.map((ev) => {
                          const accuracy = accuracyLabel(ev.accuracy_m);
                          return (
                          <li key={ev.id} className="py-2.5">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <b className="text-[15px]">{name(ev.user_id)}</b>
                              <span className="text-[13px] text-mut">{fmtDateTime(ev.occurred_at)}</span>
                            </div>
                            <p className="mt-0.5 text-[13px] text-mut">{ev.job_name ?? "No job"} · {ev.event_kind.replace("_", " ")} · {ev.lat != null && ev.lng != null ? `${ev.lat.toFixed(5)}, ${ev.lng.toFixed(5)}` : "No coordinates stored"}{accuracy !== reason ? ` · ${accuracy}` : ""}</p>
                            {replaced.has(ev.entry_id) ? <p className="mt-0.5 text-[13px] font-semibold text-bronze-deep">Replaced by a correction. The original attendance record stays.</p> : null}
                          </li>
                          );
                        })}
                      </ul>
                    </details>
                  ))}
                </div>
              ) : <p className="mt-3 text-mut">No location exceptions in this period.</p>}
            </>
          )}
        </>
      ) : null}

      <h2 className="h-sec mt-8">Checked in now</h2>
      <div className="mt-3 grid gap-3">
        {openList.map((e) => (
          <article key={e.id} className="card">
            <b>{name(e.user_id)}</b>
            <p className="text-[15px]">{e.job_name ?? "No job"} · since {fmtDateTime(e.clock_in)}</p>
          </article>
        ))}
        {!openList.length && <p className="text-mut">Nobody is checked in.</p>}
      </div>

      <h2 className="h-sec mt-8">Today</h2>
      <div className="mt-3 grid gap-3">
        {todayPunches.map((e) => (
          <article key={e.id} className="card">
            <b>{name(e.user_id)}</b>
            <p className="text-[15px]">{fmtTime(e.clock_in)} – {e.clock_out ? fmtTime(e.clock_out) : "open"} · {(workedMs(e, now) / 36e5).toFixed(2)} h</p>
            <p className="text-[13px] text-mut">{e.job_name ?? "No job"}{e.source ? ` · ${e.source}` : ""}</p>
            {e.admin_closed ? <p className="text-[13px] font-semibold text-bronze-deep">{ADMIN_CLOSED_LABEL}</p> : null}
          </article>
        ))}
        {!todayPunches.length && <p className="text-mut">No punches today.</p>}
      </div>

      {notYet.length > 0 && (
        <>
          <h2 className="h-sec mt-8">Scheduled, not checked in</h2>
          <ul className="mt-3 grid gap-2">{notYet.map((p) => <li key={p.id} className="card">{p.full_name || p.email}</li>)}</ul>
        </>
      )}

      <h2 className="h-sec mt-8">Missing records</h2>
      <div className="mt-3 grid gap-2">
        {missing.map((x, i) => <div key={i} className="card"><b>{name(x.user_id)}</b><div className="text-[13px] text-mut">{fmtDate(x.work_date)} · {x.kind} · {x.detail}</div></div>)}
        {!missing.length && <p className="text-mut">No missing records in this period.</p>}
      </div>

      <h2 className="h-sec mt-8">Pay-period summary</h2>
      <p className="text-[13px] text-mut">{fmtDate(from)} to {fmtDate(to)}. Regular, overtime, and double-time are hours, including the California 7th-day rule.</p>
      <div className="mt-3 grid gap-3">
        {!summary.length && <p className="text-mut">No hours in this period.</p>}
        {summary.map(({ p, split, total, premiums }) => (
          <article key={p.id} className="card">
            <b>{p.full_name || p.email}</b>
            <p className="text-[15px]">Reg {split.regular.toFixed(2)} · OT {split.overtime.toFixed(2)} · DT {split.double.toFixed(2)} · {total.toFixed(2)} h</p>
            {premiums > 0 && <p className="text-[13px] text-bronze">{premiums} meal premium flag{premiums === 1 ? "" : "s"}</p>}
          </article>
        ))}
      </div>

      <h2 className="h-sec mt-8">Hours by project</h2>
      <div className="mt-3 grid gap-2">
        {[...byProject].sort((a, b) => b[1] - a[1]).map(([label, h]) => (
          <div key={label} className="card flex justify-between gap-3"><span>{label}</span><b className="tabular-nums">{h.toFixed(2)} h</b></div>
        ))}
        {!byProject.size && <p className="text-mut">No project hours in this period.</p>}
      </div>
    </div>
  );
}
