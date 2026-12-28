import { OFFICE, requireRole, isAssignableStaff } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import Flash from "@/components/Flash";
import { publishShift } from "../actions";
import { loadDirectory } from "@/lib/directory";

export default async function SchedulePage({ searchParams }: PageProps<"/office/schedule">) {
  const sp = await searchParams;
  const { supabase, profile } = await requireRole(OFFICE);
  if (profile.role === "finance") {
    return (
      <div>
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Field</p>
        <h1 className="h-page mt-1">Crew schedule</h1>
        <p className="mt-3 text-[15px] text-mut">The schedule is restricted.</p>
      </div>
    );
  }
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
  const [{ data: people }, { data: jobs }, { data: rows, error }] = await Promise.all([
    loadDirectory(supabase).then((data) => ({ data })),
    supabase.from("jobs").select("id, name").eq("active", true).order("name"),
    supabase.from("schedules").select("id, user_id, project_id, work_date, start_time, end_time, published_at, notes").gte("work_date", today).order("work_date").limit(40),
  ]);
  const assignable = (people ?? []).filter(isAssignableStaff);
  const name = (id: string) => people?.find((p) => p.id === id)?.full_name || people?.find((p) => p.id === id)?.email || "Person";
  const job = (id: string | null) => jobs?.find((j) => j.id === id)?.name ?? "No job";
  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Field</p>
      <h1 className="h-page mt-1">Crew schedule</h1>
      <p className="mt-2 max-w-2xl text-mut">Publish a shift and the employee sees the reporting time, place, and supervisor on their phone. Only the job&apos;s project manager, superintendent, or an administrator can save it.</p>
      <Flash sp={sp} />
      <form action={publishShift} className="card mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="label">Employee<select name="user_id" required className="input" defaultValue=""><option value="" disabled>Choose</option>{assignable.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}</select></label>
        <label className="label">Job<select name="project_id" required className="input" defaultValue=""><option value="" disabled>Choose</option>{(jobs ?? []).map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}</select></label>
        <label className="label">Date<input type="date" name="work_date" required defaultValue={today} className="input" /></label>
        <label className="label">Report by<input type="time" name="report_time" required defaultValue="06:30" className="input" /></label>
        <label className="label">Work starts<input type="time" name="start_time" required defaultValue="07:00" className="input" /></label>
        <label className="label">Work ends<input type="time" name="end_time" required defaultValue="15:30" className="input" /></label>
        <label className="label sm:col-span-2">Note<input name="notes" className="input" placeholder="Gate code, school in session" /></label>
        <label className="flex items-center gap-2"><input type="checkbox" name="published" defaultChecked className="h-5 w-5" /> Publish to the employee</label>
        <div><button className="btn-ink">Save shift</button></div>
      </form>
      {error && <p className="mt-4 font-semibold text-bronze">{error.message}</p>}
      <ul className="mt-6 divide-y divide-line">
        {(rows ?? []).map((r) => (
          <li key={r.id} className="flex flex-wrap justify-between gap-2 py-2">
            <span><b>{fmtDate(r.work_date)}</b> · {name(r.user_id)} · {job(r.project_id)}<span className="block text-[13px] text-mut">{String(r.start_time).slice(0, 5)} to {String(r.end_time).slice(0, 5)}{r.notes ? ` · ${r.notes}` : ""}</span></span>
            <span className="text-[13px] text-mut">{r.published_at ? "Published" : "Hidden"}</span>
          </li>
        ))}
        {!rows?.length && !error && <li className="py-3 text-mut">No upcoming shifts.</li>}
      </ul>
    </div>
  );
}
