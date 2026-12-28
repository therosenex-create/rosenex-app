import Link from "next/link";
import { FINANCE, OFFICE, requireRole, isAssignableStaff } from "@/lib/auth";
import { fmtDate, money } from "@/lib/format";
import { PROJECT_STATUSES, type Project } from "@/lib/projects";
import StatusPill from "@/components/StatusPill";
import { createProject } from "../../projects/actions";
import { loadDirectory } from "@/lib/directory";
import { PageHeader } from "@/components/ui";

export default async function Projects({ searchParams }: PageProps<"/office/projects">) {
  const sp = await searchParams;
  const status = typeof sp.status === "string" ? sp.status : "";
  const q = typeof sp.q === "string" ? sp.q.toLowerCase() : "";
  const { supabase, profile } = await requireRole(OFFICE);
  const books = FINANCE.includes(profile.role);
  const [{ data }, { data: staff }, { data: tasks }, moneyRows] = await Promise.all([
    supabase.from("jobs").select("id,name,job_no,client,location,description,status,active,pm_id,super_id,start_date,end_date,prevailing_wage,bid_id,created_at,updated_at").order("created_at", { ascending: false }),
    loadDirectory(supabase).then((data) => ({ data })),
    supabase.from("tasks").select("project_id,status,due_date").neq("status", "Done"),
    books ? supabase.rpc("job_contract_list") : Promise.resolve({ data: [] }),
  ]);
  const moneyById = new Map(((moneyRows.data ?? []) as { id: string; contract_value: number | null }[]).map((r) => [r.id, r.contract_value]));
  let rows = ((data ?? []) as Project[]).map((p) => ({ ...p, contract_value: books ? moneyById.get(p.id) ?? null : null }));
  if (status) rows = rows.filter((p) => p.status === status);
  else rows = rows.filter((p) => !["Complete", "Closed"].includes(p.status));
  if (q) rows = rows.filter((p) => [p.name, p.job_no, p.client, p.location].join(" ").toLowerCase().includes(q));
  const name = (id: string | null) => { const p = staff?.find((x) => x.id === id); return p ? p.full_name || p.email : "—"; };
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
  const openTasks = (pid: string) => (tasks ?? []).filter((t) => t.project_id === pid);
  const assignable = (staff ?? []).filter(isAssignableStaff);
  const managers = assignable.filter((p) => p.role !== "employee");
  return (
    <div>
      <PageHeader eyebrow="Office records" title="Projects" detail="Awarded bids become projects automatically. Crews clock into Pre-construction and Active projects." />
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
      <div className="table-shell mt-4"><table className="tbl min-w-[980px]">
        <thead><tr><th>Project</th><th>Client</th><th>PM</th><th>Schedule</th><th className="num">Open tasks</th><th className="num">Contract</th><th>Status</th></tr></thead>
        <tbody>{rows.map((p) => { const t = openTasks(p.id); const late = t.filter((x) => x.due_date && x.due_date < today).length; return (
          <tr key={p.id}>
            <td><Link href={`/projects/${p.id}`} className="font-semibold text-bronze-deep underline">{p.name}</Link><div className="text-[13px] text-mut">{[p.job_no, p.location].filter(Boolean).join(" · ") || "—"}</div></td>
            <td>{p.client || "—"}</td><td>{name(p.pm_id)}</td>
            <td className="whitespace-nowrap">{fmtDate(p.start_date)} – {fmtDate(p.end_date)}</td>
            <td className="num">{t.length}{late > 0 && <span className="ml-1 font-semibold text-bronze">({late} late)</span>}</td>
            <td className="num">{books ? (p.contract_value != null ? money(Number(p.contract_value), 0) : "Not entered") : "—"}</td>
            <td><StatusPill status={p.status} /></td>
          </tr>); })}
        {!rows.length && <tr><td colSpan={7} className="py-6 text-center text-mut">No projects match.</td></tr>}</tbody>
      </table></div>
    </div>
  );
}
