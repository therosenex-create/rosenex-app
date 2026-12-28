import Link from "next/link";
import { isOffice, requireRole, STAFF, isAssignableStaff } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { TASK_STATUSES, type Task } from "@/lib/projects";
import StatusPill from "@/components/StatusPill";
import { createTask, setTaskStatus } from "../projects/actions";
import { loadDirectory } from "@/lib/directory";

export default async function Tasks({ searchParams }: PageProps<"/tasks">) {
  const sp = await searchParams;
  const { supabase, profile } = await requireRole(STAFF);
  const office = isOffice(profile.role);
  const view = typeof sp.view === "string" ? sp.view : "mine";
  const status = typeof sp.status === "string" ? sp.status : "open";
  const [{ data }, { data: projects }, { data: staff }] = await Promise.all([
    supabase.from("tasks").select("*").order("due_date", { ascending: true, nullsFirst: false }).limit(1000),
    supabase.from("jobs").select("id,name,active").order("name"),
    loadDirectory(supabase).then((data) => ({ data })),
  ]);
  let rows = (data ?? []) as Task[];
  if (view === "mine") rows = rows.filter((t) => t.assignee_id === profile.id);
  else if (view === "created") rows = rows.filter((t) => t.created_by === profile.id);
  if (status === "open") rows = rows.filter((t) => t.status !== "Done");
  else if (status !== "all") rows = rows.filter((t) => t.status === status);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
  const pname = (id: string | null) => projects?.find((x) => x.id === id)?.name ?? "General";
  const assignable = (staff ?? []).filter(isAssignableStaff);
  const name = (id: string | null) => { const x = staff?.find((y) => y.id === id); return x ? x.full_name || x.email : "—"; };
  const tabs: [string, string][] = [["mine", "Assigned to me"], ["created", "Created by me"], ...(office ? [["all", "All tasks"] as [string, string]] : [])];
  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Work</p>
      <h1 className="h-page mt-1">Tasks</h1>
      <div className="mt-4 flex flex-wrap items-end gap-2 border-b border-line">{tabs.map(([k, l]) => <Link key={k} href={`/tasks?view=${k}&status=${status}`} className={`tab ${view === k ? "tab-on" : ""}`}>{l}</Link>)}
        <form className="flex gap-2"><input type="hidden" name="view" value={view} /><select name="status" defaultValue={status} className="input w-auto"><option value="open">Open</option>{TASK_STATUSES.map((x) => <option key={x}>{x}</option>)}<option value="all">All</option></select><button className="btn">Show</button></form>
      </div>
      <details className="card mt-5">
        <summary className="cursor-pointer font-semibold text-ink">New task</summary>
        <form action={createTask} className="mt-4 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1.3fr_1fr_150px_120px_auto]">
          <label className="label">Title<input name="title" required maxLength={200} className="input" /></label>
          <label className="label">Project<select name="project_id" className="input" defaultValue=""><option value="">General (no project)</option>{projects?.filter((x) => x.active).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <label className="label">Assign to<select name="assignee_id" className="input" defaultValue={office ? "" : profile.id}>{office && <option value="">Unassigned</option>}{(office ? assignable : assignable.filter((x) => x.id === profile.id)).map((x) => <option key={x.id} value={x.id}>{x.full_name || x.email}</option>)}</select></label>
          <label className="label">Due<input type="date" name="due_date" className="input" /></label>
          <label className="label">Priority<select name="priority" defaultValue="Normal" className="input">{["Low", "Normal", "High", "Urgent"].map((x) => <option key={x}>{x}</option>)}</select></label>
          <button className="btn-bronze">Add</button>
        </form>
        {!office && <p className="mt-2 text-[13px] text-mut">To assign a task to someone else, open the project and add it on its Tasks tab.</p>}
      </details>
      <div className="mt-5 overflow-x-auto"><table className="tbl min-w-[860px]">
        <thead><tr><th>Task</th><th>Project</th><th>Assigned to</th><th>Due</th><th>Priority</th><th>Status</th></tr></thead>
        <tbody>{rows.map((t) => (
          <tr key={t.id} className={t.status === "Done" ? "opacity-60" : ""}>
            <td><Link href={`/tasks/${t.id}`} className="font-semibold text-bronze-deep underline">{t.title}</Link></td>
            <td>{t.project_id ? <Link href={`/projects/${t.project_id}?tab=tasks`} className="underline">{pname(t.project_id)}</Link> : "General"}</td>
            <td>{name(t.assignee_id)}</td>
            <td className={`whitespace-nowrap ${t.due_date && t.due_date < today && t.status !== "Done" ? "font-semibold text-bronze" : ""}`}>{fmtDate(t.due_date)}</td>
            <td><StatusPill status={t.priority} /></td>
            <td><form action={setTaskStatus} className="flex gap-2"><input type="hidden" name="id" value={t.id} /><select name="status" defaultValue={t.status} className="input min-h-9 w-auto py-1">{TASK_STATUSES.map((x) => <option key={x}>{x}</option>)}</select><button className="btn min-h-9">Set</button></form></td>
          </tr>))}
          {!rows.length && <tr><td colSpan={6} className="py-6 text-center text-mut">No tasks here.</td></tr>}</tbody>
      </table></div>
    </div>
  );
}
