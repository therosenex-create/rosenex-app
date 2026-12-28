import { STAFF, requireRole } from "@/lib/auth";
import { fmtDateTime, fmtTime, fmtDate } from "@/lib/format";
import { serverNow, dayKey, weekDays, weekStart, workedMs, type Entry } from "@/lib/time";
import { loadExcludedPunchIds, markExcluded } from "@/lib/directory";
import Link from "next/link";
import type { Task } from "@/lib/projects";
import StatusPill from "@/components/StatusPill";
import TimeClock from "./TimeClock";
import RingStat from "@/components/RingStat";

export default async function Crew() {
  const { supabase, profile } = await requireRole(STAFF, { skipMfa: true });
  const ws = weekStart(0);
  const since = weekStart(1);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
  const [{ data: jobs }, { data: entries }, { data: posts }, { data: myTasks }, { data: myMemberships }, schedule] = await Promise.all([
    supabase.rpc("clock_jobs"),
    supabase.from("time_entries").select("*").is("voided_at", null).eq("user_id", profile.id).gte("clock_in", since.toISOString()).order("clock_in", { ascending: false }),
    supabase.from("announcements").select("*").order("pinned", { ascending: false }).order("created_at", { ascending: false }).limit(6),
    supabase.from("tasks").select("*").eq("assignee_id", profile.id).neq("status", "Done").order("due_date", { ascending: true, nullsFirst: false }).limit(20),
    supabase.from("jobs").select("id,name,location,status,pm_id,super_id").eq("active", true).order("name"),
    supabase.rpc("my_schedule", { p_from: today, p_to: today }),
  ]);
  const tasks = (myTasks ?? []) as Task[];
  const projects = myMemberships ?? [];
  const excluded = await loadExcludedPunchIds(supabase);
  const list = markExcluded((entries ?? []) as Entry[], excluded);
  const shift = list.find((e) => !e.clock_out && !e.excluded_from_hours) ?? null;
  const now = serverNow();
  const days = weekDays(ws);
  const byDay = Object.fromEntries(days.map((d) => [d, 0]));
  list.filter((e) => new Date(e.clock_in) >= ws).forEach((e) => { const k = dayKey(e.clock_in); if (k in byDay) byDay[k] += workedMs(e, now); });
  const weekH = Object.values(byDay).reduce((a, b) => a + b, 0) / 36e5;
  const maxH = Math.max(8, ...Object.values(byDay).map((v) => v / 36e5));
  const jobList = (jobs ?? []) as { id: string; name: string; location: string | null; job_no?: string | null }[];
  const scheduledId = ((schedule.data ?? []) as { project_id: string | null }[]).find((s) => s.project_id)?.project_id ?? null;
  const lastJobId = list.find((e) => e.job_id)?.job_id ?? null;
  const defaultJobId = (scheduledId && jobList.some((j) => j.id === scheduledId) ? scheduledId : null)
    ?? (lastJobId && jobList.some((j) => j.id === lastJobId) ? lastJobId : null)
    ?? jobList[0]?.id
    ?? null;

  return (
    <div>
      <div className="mb-6 rounded-[24px] border border-line bg-[linear-gradient(135deg,#fffdf9,#f4ede3)] px-5 py-5 shadow-[0_16px_40px_rgba(26,25,23,0.05)]">
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Crew</p>
        <h1 className="h-page mt-1">My work</h1>
        <p className="mt-2 max-w-2xl text-mut">Hi {profile.full_name?.split(" ")[0] || "there"}. Check in at the job and check out when you leave. The phone home is <Link href="/mobile" className="font-semibold text-bronze-deep underline">/mobile</Link>. <Link href="/documents" className="font-semibold text-bronze-deep underline">Pay, tax, and your own documents</Link> are on My documents. <Link href="/crew/safety" className="font-semibold text-bronze-deep underline">Safety, tailgate, and training</Link>.</p>
      </div>
      {((schedule.data ?? []) as { project_name?: string | null; report_time?: string | null; address?: string | null; contact_name?: string | null }[]).length > 0 && (
        <section className="card mb-6">
          <h2 className="h-sec">Today&apos;s schedule</h2>
          <ul className="mt-3 divide-y divide-line">{((schedule.data ?? []) as { id?: string; project_name?: string | null; report_time?: string | null; start_time?: string | null; address?: string | null; contact_name?: string | null }[]).map((s, i) => (
            <li key={s.id ?? i} className="py-2"><b>{s.project_name ?? "Scheduled job"}</b><span className="block text-[13px] text-mut">{[s.report_time ? `Report ${s.report_time}` : null, s.address, s.contact_name].filter(Boolean).join(" · ") || "Details on the schedule"}</span></li>
          ))}</ul>
        </section>
      )}
      <div className="mb-6 grid gap-3 md:grid-cols-2">
        <RingStat label="Hours this week" value={weekH.toFixed(2)} hint="Preview from your stored punches" pct={null} />
        <RingStat label="Open tasks" value={String(tasks.length)} hint="Assigned to you" pct={null} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <TimeClock shift={shift} jobs={jobList} defaultJobId={defaultJobId} employeeName={profile.full_name || "Crew"} />
        <section className="card">
          <div className="flex items-baseline justify-between"><h2 className="h-sec">This week</h2><b className="font-display text-3xl tabular-nums">{weekH.toFixed(2)} h</b></div>
          <ul className="mt-3 space-y-2">
            {days.map((d) => { const h = byDay[d] / 36e5; return (
              <li key={d} className="grid grid-cols-[90px_1fr_56px] items-center gap-2 text-[15px]">
                <span>{fmtDate(d).replace(/, \d{4}$/, "")}</span>
                <span className="h-1.5 rounded-full bg-panel"><span className="block h-1.5 rounded-full bg-ok" style={{ width: `${(h / maxH) * 100}%` }} /></span>
                <span className="num">{h.toFixed(2)}</span>
              </li>); })}
          </ul>
          {weekH > 40 && <p className="mt-3 text-sm font-semibold text-bronze">Over 40 hours this week. Overtime rules apply.</p>}
          <div className="mt-4 flex flex-wrap gap-2"><Link href="/timesheets" className="btn">Review and submit timesheet</Link><Link href="/approvals" className="btn">Request time off</Link></div>
        </section>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section className="card">
          <div className="flex items-baseline justify-between"><h2 className="h-sec">My tasks</h2><Link href="/tasks" className="text-sm font-semibold text-bronze-deep underline">All tasks</Link></div>
          <ul className="mt-3 divide-y divide-line">{tasks.map((t) => (
            <li key={t.id} className="flex justify-between gap-3 py-2"><span><Link href={`/tasks/${t.id}`} className="font-semibold text-bronze-deep underline">{t.title}</Link>
              <span className={`block text-[13px] ${t.due_date && t.due_date < today ? "font-semibold text-bronze" : "text-mut"}`}>{t.due_date ? `due ${fmtDate(t.due_date)}` : "no due date"}</span></span><StatusPill status={t.status} /></li>))}
            {!tasks.length && <li className="py-2 text-mut">Nothing assigned to you.</li>}</ul>
        </section>
        <section className="card">
          <h2 className="h-sec">My projects</h2>
          <ul className="mt-3 divide-y divide-line">{projects.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-2"><span><Link href={`/projects/${p.id}`} className="font-semibold text-bronze-deep underline">{p.name}</Link><span className="block text-[13px] text-mut">{p.location ?? ""}</span></span>
              <Link href={`/projects/${p.id}/reports/new`} className="btn min-h-9">Daily report</Link></li>))}
            {!projects.length && <li className="py-2 text-mut">You haven&apos;t been added to a project team yet.</li>}</ul>
        </section>
      </div>

      <div className="mt-8 grid min-w-0 gap-6 lg:grid-cols-[1.2fr_1fr]">
        <section className="min-w-0 max-w-full">
          <h2 className="h-sec">Recent shifts</h2>
          <div className="mt-3 grid gap-2 md:hidden">
            {list.map((e) => (
              <article key={e.id} className="card min-w-0">
                <b>{fmtDate(dayKey(e.clock_in))}</b>
                <p className="text-[15px]">{e.job_name ?? "No job"}</p>
                <p className="text-[15px]">{fmtTime(e.clock_in)} – {e.clock_out ? fmtTime(e.clock_out) : "open"} · {(workedMs(e, now) / 36e5).toFixed(2)} h</p>
                <p className="text-[13px] text-mut">{Math.max(e.break_minutes, e.meal_minutes ?? 0)}m unpaid{e.meal_minutes ? ` · ${e.meal_minutes}m meal` : ""}</p>
              </article>
            ))}
            {!list.length && <p className="text-mut">No shifts in the last two weeks.</p>}
          </div>
          <div className="mt-3 hidden max-w-full overflow-x-auto md:block"><table className="tbl w-full">
            <thead><tr><th>Date</th><th>Job</th><th>In</th><th>Out</th><th className="num">Break</th><th className="num">Hours</th></tr></thead>
            <tbody>{list.map((e) => (
              <tr key={e.id}><td className="whitespace-nowrap">{fmtDate(dayKey(e.clock_in))}</td><td>{e.job_name ?? "—"}</td><td>{fmtTime(e.clock_in)}</td><td>{e.clock_out ? fmtTime(e.clock_out) : "open"}</td><td className="num">{Math.max(e.break_minutes, e.meal_minutes ?? 0)}m{e.meal_minutes ? ` · ${e.meal_minutes}m meal` : ""}</td><td className="num">{(workedMs(e, now) / 36e5).toFixed(2)}</td></tr>
            ))}{!list.length && <tr><td colSpan={6} className="py-6 text-center text-mut">No shifts in the last two weeks.</td></tr>}</tbody>
          </table></div>
        </section>
        <section>
          <h2 className="h-sec">Company board</h2>
          <div className="mt-3 space-y-3">
            {(posts ?? []).map((p) => (
              <article key={p.id} className="card">
                <div className="flex items-center gap-2">{p.pinned && <span className="pill text-bronze">Pinned</span>}<h3 className="text-xl font-bold text-ink">{p.title}</h3></div>
                {p.body && <p className="mt-1 whitespace-pre-wrap text-[15px]">{p.body}</p>}
                <p className="mt-2 text-[13px] text-mut">{fmtDateTime(p.created_at)}</p>
              </article>
            ))}
            {!posts?.length && <p className="text-mut">No announcements.</p>}
          </div>
        </section>
      </div>
    </div>
  );
}
