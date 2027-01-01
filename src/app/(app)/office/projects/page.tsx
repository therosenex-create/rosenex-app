import Link from "next/link";
import { FINANCE, OFFICE, requireRole, isAssignableStaff } from "@/lib/auth";
import { fmtDate, money } from "@/lib/format";
import { PROJECT_STATUSES, type Project } from "@/lib/projects";
import StatusPill from "@/components/StatusPill";
import { createProject } from "../../projects/actions";
import { loadDirectory } from "@/lib/directory";
import { PageHeader } from "@/components/ui";
import { CountBars } from "@/components/dashboard/Charts";

export default async function Projects({ searchParams }: PageProps<"/office/projects">) {
  const sp = await searchParams;
  const status = typeof sp.status === "string" ? sp.status : "";
  const q = typeof sp.q === "string" ? sp.q.toLowerCase() : "";
  const { supabase, profile } = await requireRole(OFFICE);
  const books = FINANCE.includes(profile.role);
  const [{ data }, { data: staff }, { data: tasks }, moneyRows] = await Promise.all([
    supabase.from("jobs").select("id,name,job_no,client,location,description,status,active,pm_id,super_id,start_date,end_date,prevailing_wage,bid_id,created_at,updated_at").order("created_at", { ascending: false }),
    loadDirectory(supabase).then((data) => ({ data })),
    supabase.from("tasks").select("project_id,status,due_date"),
    books ? supabase.rpc("job_contract_list") : Promise.resolve({ data: [] }),
  ]);
  const moneyById = new Map(((moneyRows.data ?? []) as { id: string; contract_value: number | null }[]).map((r) => [r.id, r.contract_value]));
  let rows = ((data ?? []) as Project[]).map((p) => ({ ...p, contract_value: books ? moneyById.get(p.id) ?? null : null }));
  if (status) rows = rows.filter((p) => p.status === status);
  else rows = rows.filter((p) => !["Complete", "Closed"].includes(p.status));
  if (q) rows = rows.filter((p) => [p.name, p.job_no, p.client, p.location].join(" ").toLowerCase().includes(q));
  const name = (id: string | null) => { const p = staff?.find((x) => x.id === id); return p ? p.full_name || p.email : "—"; };
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
  const openTasks = (pid: string) => (tasks ?? []).filter((t) => t.project_id === pid && t.status !== "Done");
  const taskShare = (pid: string) => {
    const all = (tasks ?? []).filter((t) => t.project_id === pid);
    const done = all.filter((t) => t.status === "Done").length;
    return all.length ? { done, total: all.length, pct: Math.round((done / all.length) * 100) } : null;
  };
  const assignable = (staff ?? []).filter(isAssignableStaff);
  const managers = assignable.filter((p) => p.role !== "employee");
  const statusCounts = PROJECT_STATUSES.map((label) => ({ key: label, label, count: ((data ?? []) as Project[]).filter((p) => p.status === label).length })).filter((r) => r.count > 0);
  const scheduleShare = (start: string | null, end: string | null) => {
    if (!start || !end || end < start) return null;
    const total = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 864e5);
    if (total <= 0) return null;
    const elapsed = Math.min(total, Math.max(0, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 864e5)));
    return { elapsed, total, pct: Math.round((elapsed / total) * 100) };
  };
  return (
    <div>
      <PageHeader eyebrow="Office records" title="Projects" detail="Awarded bids become projects automatically. Crews clock into Pre-construction and Active projects." />
      <section className="card mt-5">
        <h2 className="h-sec">Projects by status</h2>
        <p className="mt-1 text-[13px] text-mut">Counts come from stored project statuses.</p>
        <div className="mt-3"><CountBars rows={statusCounts} empty="No stored project statuses." /></div>
      </section>
      <details className="card mt-5">
        <summary className="cursor-pointer font-semibold text-ink">New project</summary>
        <form action={createProject} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="label sm:col-span-2">Project name *<input name="name" required className="input" placeholder="Poway USD parking lot rehab" /></label>
          <label className="label">Job / contract no.<input name="job_no" className="input" /></label>
          <label className="label">Status<select name="status" defaultValue="Active" className="input">{PROJECT_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label className="label">Client / agency<input name="client" className="input" /></label>
          <label className="label">Location<input name="location" className="input" /></label>
          <label className="label">Project manager<select name="pm_id" className="input" defaultValue=""><option value="">—</option>{managers.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}</select></label>
          <label className="label">Superintendent / foreman<select name="super_id" className="input" defaultValue=""><option value="">—</option>{assignable.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}</select></label>
          {books && <label className="label">Contract value ($)<input name="contract_value" inputMode="decimal" className="input" /></label>}
          {books && <label className="label">Cost budget ($)<input name="budget" inputMode="decimal" className="input" /></label>}
          <label className="label">Start<input type="date" name="start_date" className="input" /></label>
          <label className="label">Finish<input type="date" name="end_date" className="input" /></label>
          <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" name="prevailing_wage" className="h-5 w-5" /> Prevailing wage (public works)</label>
          <div className="sm:col-span-2 lg:col-span-4"><button className="btn-bronze">Create project</button></div>
        </form>
      </details>
      <form className="mt-5 flex flex-wrap items-end gap-2">
        <label className="label w-64">Search<input name="q" defaultValue={q} className="input" placeholder="Name, job no., client" /></label>
        <label className="label w-48">Status<select name="status" defaultValue={status} className="input"><option value="">Open projects</option>{PROJECT_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
        <button className="btn">Filter</button>
      </form>
      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {rows.map((p) => {
          const t = openTasks(p.id);
          const late = t.filter((x) => x.due_date && x.due_date < today).length;
          return (
            <Link key={p.id} href={`/projects/${p.id}`} className="card block transition hover:-translate-y-0.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-display text-[20px] font-medium tracking-tight text-ink">{p.name}</div>
                  <div className="mt-1 text-[13px] text-mut">{[p.job_no, p.location].filter(Boolean).join(" · ") || "No job number"}</div>
                </div>
                <StatusPill status={p.status} />
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-[13px]">
                <div><dt className="text-mut">Client</dt><dd>{p.client || "Not entered"}</dd></div>
                <div><dt className="text-mut">Project manager</dt><dd>{p.pm_id ? name(p.pm_id) : "Not entered"}</dd></div>
                <div><dt className="text-mut">Schedule</dt><dd>{p.start_date || p.end_date ? `${fmtDate(p.start_date)} – ${fmtDate(p.end_date)}` : "Not entered"}</dd></div>
                <div><dt className="text-mut">Open tasks</dt><dd>{t.length}{late > 0 ? ` · ${late} late` : ""}</dd></div>
                <div className="col-span-2"><dt className="text-mut">Contract</dt><dd>{books ? (p.contract_value != null ? money(Number(p.contract_value), 0) : "Not entered") : "Restricted"}</dd></div>
              </dl>
              {taskShare(p.id) ? (
                <div className="mt-3">
                  <div className="flex justify-between text-[12px] text-mut"><span>Task completion</span><span>{taskShare(p.id)!.done} of {taskShare(p.id)!.total}</span></div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-paper-2"><div className="h-full rounded-full bg-ok" style={{ width: `${taskShare(p.id)!.pct}%` }} /></div>
                </div>
              ) : <p className="mt-3 text-[12px] text-mut">No tasks yet</p>}
              {scheduleShare(p.start_date, p.end_date) ? (
                <div className="mt-3">
                  <div className="flex justify-between text-[12px] text-mut"><span>Schedule elapsed</span><span>{scheduleShare(p.start_date, p.end_date)!.elapsed} of {scheduleShare(p.start_date, p.end_date)!.total} days</span></div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-paper-2"><div className="h-full rounded-full bg-ok" style={{ width: `${scheduleShare(p.start_date, p.end_date)!.pct}%` }} /></div>
                </div>
              ) : <p className="mt-3 text-[12px] text-mut">Schedule dates not entered</p>}
            </Link>
          );
        })}
        {!rows.length && <p className="text-mut md:col-span-2 xl:col-span-3">No projects match.</p>}
      </div>
    </div>
  );
}
