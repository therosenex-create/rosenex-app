import Link from "next/link";
import { notFound } from "next/navigation";
import { isOffice, requireRole, STAFF, isAssignableStaff } from "@/lib/auth";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { TASK_STATUSES, type Task } from "@/lib/projects";
import StatusPill from "@/components/StatusPill";
import { addTaskComment, deleteTask, saveTask, setTaskStatus } from "../../projects/actions";

export default async function TaskPage({ params }: PageProps<"/tasks/[id]">) {
  const { id } = await params;
  const { supabase, profile } = await requireRole(STAFF);
  const { data } = await supabase.from("tasks").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const t = data as Task;
  const [{ data: comments }, { data: staff }, { data: project }] = await Promise.all([
    supabase.from("task_comments").select("*").eq("task_id", id).order("created_at"),
    supabase.from("profiles").select("id,full_name,email,active,access_state,employment_status").neq("role", "customer").order("full_name"),
    t.project_id ? supabase.from("jobs").select("id,name").eq("id", t.project_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const assignable = (staff ?? []).filter(isAssignableStaff);
  const name = (uid: string | null) => { const x = staff?.find((y) => y.id === uid); return x ? x.full_name || x.email : "—"; };
  const canEdit = isOffice(profile.role) || t.created_by === profile.id;
  return (
    <div className="max-w-5xl">
      <Link href={project ? `/projects/${project.id}?tab=tasks` : "/tasks"} className="text-sm font-semibold text-bronze-deep">← {project ? project.name : "Tasks"}</Link>
      <div className="mt-2 flex flex-wrap items-center gap-3"><h1 className="h-page">{t.title}</h1><StatusPill status={t.status} /><StatusPill status={t.priority} /></div>
      <p className="text-mut">Assigned to {name(t.assignee_id)} · due {fmtDate(t.due_date)} · created by {name(t.created_by)} {fmtDateTime(t.created_at)}{t.completed_at ? ` · done ${fmtDateTime(t.completed_at)}` : ""}</p>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          {t.description && <section className="card"><div className="label">Details</div><p className="whitespace-pre-wrap">{t.description}</p></section>}
          <section className="card">
            <h2 className="h-sec">Comments</h2>
            <ul className="mt-3 divide-y divide-line">{(comments ?? []).map((c) => (
              <li key={c.id} className="py-3"><b>{name(c.author_id)}</b> <span className="text-[13px] text-mut">{fmtDateTime(c.created_at)}</span><p className="whitespace-pre-wrap">{c.body}</p></li>))}
              {!comments?.length && <li className="py-2 text-mut">No comments yet.</li>}</ul>
            <form action={addTaskComment} className="mt-3 flex gap-2"><input type="hidden" name="task_id" value={t.id} /><input name="body" required className="input" placeholder="Update, question or note" /><button className="btn-ink">Post</button></form>
          </section>
        </div>
        <aside className="space-y-4">
          <form action={setTaskStatus} className="card grid gap-3"><input type="hidden" name="id" value={t.id} />
            <h2 className="h-sec">Status</h2>
            <div className="grid grid-cols-2 gap-2">{TASK_STATUSES.map((x) => <button key={x} name="status" value={x} className={x === t.status ? "btn-ink" : "btn"}>{x}</button>)}</div>
          </form>
          {canEdit && (
            <form action={saveTask} className="card grid gap-3"><input type="hidden" name="id" value={t.id} /><input type="hidden" name="status" value={t.status} />
              <h2 className="h-sec">Edit</h2>
              <label className="label">Title<input name="title" defaultValue={t.title} required className="input" /></label>
              <label className="label">Assign to<select name="assignee_id" defaultValue={t.assignee_id ?? ""} className="input"><option value="">Unassigned</option>{assignable.map((x) => <option key={x.id} value={x.id}>{x.full_name || x.email}</option>)}</select></label>
              <label className="label">Due<input type="date" name="due_date" defaultValue={t.due_date ?? ""} className="input" /></label>
              <label className="label">Priority<select name="priority" defaultValue={t.priority} className="input">{["Low", "Normal", "High", "Urgent"].map((x) => <option key={x}>{x}</option>)}</select></label>
              <label className="label">Details<textarea name="description" rows={4} defaultValue={t.description ?? ""} className="input" /></label>
              <button className="btn-ink">Save</button>
            </form>
          )}
          {canEdit && <form action={deleteTask} className="card"><input type="hidden" name="id" value={t.id} /><label className="flex items-center gap-2 text-[15px]"><input type="checkbox" required className="h-5 w-5" /> Delete this task permanently</label><button className="btn mt-3">Delete task</button></form>}
        </aside>
      </div>
    </div>
  );
}
