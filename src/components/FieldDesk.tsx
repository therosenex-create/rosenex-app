import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fmtDate } from "@/lib/format";
import { weekStart } from "@/lib/time";
import { Panel, Empty } from "@/components/ui";

type Person = { id: string; full_name: string | null; email: string | null; role?: string; active?: boolean };
type Job = { id: string; name: string; pm_id?: string | null; super_id?: string | null; active?: boolean };
type Task = { id: string; title: string; project_id: string | null; assignee_id: string | null; due_date: string | null; status: string };

/** Field operations the office reviews: who is out, what was filed, what is missing. */
export async function FieldDesk({ supabase, people, jobs, tasks, openCount, crewTimeVisible = true, booksVisible = false, scheduleVisible = true }: {
  supabase: SupabaseClient; people: Person[]; jobs: Job[]; tasks: Task[]; openCount: number; crewTimeVisible?: boolean; booksVisible?: boolean; scheduleVisible?: boolean;
}) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
  const week = weekStart(0).toISOString();
  const monday = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(weekStart(0));
  const [schedules, reports, photos, corrections, batches, weekEntries, weekSheets, todayPunches] = await Promise.all([
    supabase.from("schedules").select("id, user_id, project_id, work_date, start_time, report_time").eq("work_date", today).not("published_at", "is", null),
    supabase.from("daily_reports").select("id, project_id, author_id, report_date, status, work_performed").eq("report_date", today),
    supabase.from("project_files").select("id, project_id, name, created_at, uploaded_by, daily_report_id").eq("category", "Photo").order("created_at", { ascending: false }).limit(8),
    supabase.from("time_corrections").select("id, user_id, kind, status, created_at").eq("status", "Pending").order("created_at", { ascending: false }).limit(12),
    booksVisible
      ? supabase.from("payroll_import_batches").select("id, doc_type, status, pay_date").in("status", ["Review", "Finance approved"]).limit(8)
      : Promise.resolve({ data: [] as { id: string; doc_type: string; status: string; pay_date: string | null }[] }),
    supabase.from("time_entries_effective").select("user_id").gte("clock_in", week),
    supabase.from("timesheets").select("user_id, status").eq("week_start", monday),
    supabase.from("time_entries_effective").select("user_id, clock_in").gte("clock_in", `${today}T00:00:00-08:00`),
  ]);
  const name = (id: string | null) => { const p = people.find((x) => x.id === id); return p?.full_name || p?.email || "Someone"; };
  const jobName = (id: string | null) => jobs.find((j) => j.id === id)?.name ?? "Job";
  const shifts = schedules.error ? [] : (schedules.data ?? []);
  const filed = reports.error ? [] : (reports.data ?? []);
  const filedKey = new Set(filed.map((r) => `${r.author_id}:${r.project_id}`));
  const punchedToday = new Set((todayPunches.data ?? []).map((e) => e.user_id as string));
  const nowHm = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
  const missingReports = shifts.filter((s) => {
    const due = String(s.report_time || s.start_time || "23:59").slice(0, 5);
    return s.project_id && punchedToday.has(s.user_id) && nowHm >= due && !filedKey.has(`${s.user_id}:${s.project_id}`);
  });
  const lateTasks = tasks.filter((t) => t.due_date && t.due_date < today && t.status !== "Done");
  const submitted = new Set((weekSheets.data ?? []).filter((t) => t.status !== "Draft" && t.status !== "Rejected").map((t) => t.user_id));
  const missingSheets = [...new Set((weekEntries.data ?? []).map((e) => e.user_id))].filter((id) => !submitted.has(id));
  return (
    <div className="mt-8 grid gap-6 lg:grid-cols-3">
      <Panel title="Today's schedule" href="/office/schedule">
        {scheduleVisible ? shifts.slice(0, 8).map((s) => (
          <li key={s.id} className="py-2"><b>{name(s.user_id)}</b><span className="block text-[13px] text-mut">{jobName(s.project_id)} · report {String(s.report_time ?? s.start_time).slice(0, 5)}</span></li>
        )) : null}
        {scheduleVisible && !shifts.length && <Empty>{schedules.error ? "Schedule is not available yet." : "No published shifts today."}</Empty>}
        {!scheduleVisible && <Empty>The schedule is restricted.</Empty>}
      </Panel>
      <Panel title="Daily reports today" href="/office/projects">
        {filed.slice(0, 8).map((r) => (
          <li key={r.id} className="py-2"><Link href={`/projects/${r.project_id}/reports/${r.id}`} className="font-semibold text-bronze-deep underline">{name(r.author_id)}</Link><span className="block text-[13px] text-mut">{jobName(r.project_id)} · {r.status ?? "Submitted"}</span></li>
        ))}
        {!filed.length && <Empty>No reports filed today.</Empty>}
      </Panel>
      <Panel title="Missing a daily report">
        {crewTimeVisible ? missingReports.slice(0, 8).map((s) => <li key={s.id} className="py-2">{name(s.user_id)} <span className="text-mut">· {jobName(s.project_id)}</span></li>) : null}
        {crewTimeVisible && !missingReports.length && <Empty>Everyone who is scheduled has filed, or nobody is scheduled.</Empty>}
        {!crewTimeVisible && <Empty>Attendance data is restricted to the CEO.</Empty>}
      </Panel>
      <Panel title="Photos from the field">
        {(photos.data ?? []).map((f) => (
          <li key={f.id} className="py-2"><Link href={`/projects/${f.project_id}?tab=files`} className="text-bronze-deep underline">{f.name}</Link><span className="block text-[13px] text-mut">{name(f.uploaded_by)} · {jobName(f.project_id)}</span></li>
        ))}
        {!photos.data?.length && <Empty>No photos uploaded.</Empty>}
      </Panel>
      <Panel title="Needs review" href="/office/time">
        {crewTimeVisible ? <li className="py-2">{openCount} clocked in now</li> : <li className="py-2 text-mut">Attendance data is restricted to the CEO.</li>}
        {crewTimeVisible ? missingSheets.slice(0, 8).map((id) => <li key={id} className="py-2">{name(id)} has not submitted this week&apos;s timesheet</li>) : null}
        {crewTimeVisible ? (corrections.data ?? []).map((c) => <li key={c.id} className="py-2">{name(c.user_id)} · {c.kind}</li>) : null}
        {booksVisible ? (batches.data ?? []).map((b) => <li key={b.id} className="py-2"><Link href="/office/payroll" className="text-bronze-deep underline">Payroll {b.doc_type}</Link> · {b.status}{b.pay_date ? ` · ${fmtDate(b.pay_date)}` : ""}</li>) : null}
        {lateTasks.slice(0, 5).map((t) => <li key={t.id} className="py-2"><Link href={`/tasks/${t.id}`} className="text-bronze-deep underline">{t.title}</Link> <span className="text-mut">late</span></li>)}
        {crewTimeVisible && booksVisible && !corrections.data?.length && !batches.data?.length && !lateTasks.length && <Empty>No corrections, payroll batches, or late tasks waiting.</Empty>}
        {crewTimeVisible && !booksVisible && !corrections.data?.length && !lateTasks.length && <Empty>No corrections or late tasks waiting.</Empty>}
        {!crewTimeVisible && !lateTasks.length && <Empty>No late tasks waiting.</Empty>}
      </Panel>
      <Panel title="Open tasks by project" href="/tasks">
        {jobs.filter((j) => j.active !== false).slice(0, 8).map((j) => {
          const n = tasks.filter((t) => t.project_id === j.id).length;
          return n ? <li key={j.id} className="flex justify-between py-2"><Link href={`/projects/${j.id}?tab=tasks`} className="text-bronze-deep underline">{j.name}</Link><span className="num">{n}</span></li> : null;
        })}
      </Panel>
    </div>
  );
}
