import Link from "next/link";
import { notFound } from "next/navigation";
import { FINANCE, isAdmin, isOffice, isAssignableStaff, requireRole, ROLE_LABEL, STAFF, type Role } from "@/lib/auth";
import { canReviewCrewTime } from "@/lib/crewAccess";
import { loadDirectory } from "@/lib/directory";
import CatalogFileLink from "@/components/CatalogFileLink";
import { catalogKindFromPath, isStoredObjectPath } from "@/lib/driveLinks";
import { fmtDate, fmtDateTime, money } from "@/lib/format";
import { MEMBER_ROLES, PROJECT_STATUSES, TASK_STATUSES, type DailyReport, type Project, type ProjectFile, type Task } from "@/lib/projects";
import { serverNow, workedMs, type Entry } from "@/lib/time";
import StatusPill from "@/components/StatusPill";
import FileUploader from "@/components/FileUploader";
import MediaStage from "@/components/MediaStage";
import { RecordBoard, RecordCard } from "@/components/RecordBoard";
import ScrollTabs from "@/components/ScrollTabs";
import { addMember, createTask, deleteFile, removeMember, saveProject, saveProjectGeofence, setTaskStatus } from "../actions";
import { approvedGeofence } from "@/lib/geo";

const TABS = [["overview", "Overview"], ["tasks", "Tasks"], ["reports", "Daily reports"], ["files", "Files"], ["team", "Team"], ["timeline", "Timeline"]] as const

export default async function ProjectPage({ params, searchParams }: PageProps<"/projects/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const tab = TABS.some(([k]) => k === sp.tab) ? (sp.tab as string) : "overview";
  const { supabase, profile } = await requireRole(STAFF);
  const jobSelect = "id,name,job_no,client,location,description,status,active,pm_id,super_id,start_date,end_date,prevailing_wage,bid_id,created_at,updated_at,geofence_lat,geofence_lng,geofence_radius_m,geofence_label";
  const jobBasic = "id,name,job_no,client,location,description,status,active,pm_id,super_id,start_date,end_date,prevailing_wage,bid_id,created_at,updated_at";
  const jobQuery = await supabase.from("jobs").select(jobSelect).eq("id", id).maybeSingle();
  const data = jobQuery.error ? (await supabase.from("jobs").select(jobBasic).eq("id", id).maybeSingle()).data : jobQuery.data;
  if (!data) notFound();
  const contract = FINANCE.includes(profile.role) ? await supabase.rpc("job_contract_fields", { pid: id }) : { data: null };
  const moneyRow = Array.isArray(contract.data) ? contract.data[0] : contract.data;
  const p = { ...(data as Project), contract_value: moneyRow?.contract_value ?? null, budget: moneyRow?.budget ?? null };
  const [{ data: members }, { data: staff }, { data: tasks }, { data: reports }, { data: files }, { data: time }] = await Promise.all([
    supabase.from("project_members").select("*").eq("project_id", id),
    loadDirectory(supabase).then((data) => ({ data })),
    supabase.from("tasks").select("*").eq("project_id", id).order("status").order("due_date", { ascending: true, nullsFirst: false }),
    supabase.from("daily_reports").select("*").eq("project_id", id).order("report_date", { ascending: false }).limit(60),
    supabase.from("project_files").select("*").eq("project_id", id).order("created_at", { ascending: false }),
    isOffice(profile.role) ? supabase.from("time_entries_effective").select("*").eq("job_id", id) : Promise.resolve({ data: [] }),
  ]);
  const staffRows = (staff ?? []) as { id: string; full_name: string | null; email: string | null; role: string; active: boolean; access_state?: string | null; employment_status?: string | null }[];
  const assignable = staffRows.filter(isAssignableStaff);
  const name = (uid: string | null) => { const x = staffRows.find((y) => y.id === uid); return x ? x.full_name || x.email : "—"; };
  const office = isOffice(profile.role);
  const canManageTeam = isAdmin(profile.role) || profile.role === "project_manager" || [p.pm_id, p.super_id].includes(profile.id);
  const taskList = (tasks ?? []) as Task[];
  const fileList = (files ?? []) as ProjectFile[];
  const reportList = (reports ?? []) as DailyReport[];
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
  const laborHours = ((time ?? []) as Entry[]).reduce((t, e) => t + workedMs(e, serverNow()), 0) / 36e5;
  const teamIds = new Set([...(members ?? []).map((m) => m.user_id), p.pm_id, p.super_id].filter(Boolean) as string[]);
  const storedPaths = fileList.map((f) => f.path).filter(isStoredObjectPath);
  const signed = storedPaths.length ? (await supabase.storage.from("project-files").createSignedUrls(storedPaths, 3600)).data ?? [] : [];
  const url = (path: string) => signed.find((x) => x.path === path)?.signedUrl ?? null;

  return (
    <div>
      {office ? <Link href="/office/projects" className="text-sm font-semibold text-bronze-deep">← Projects</Link> : <Link href="/crew" className="text-sm font-semibold text-bronze-deep">← My work</Link>}
      <div className="mt-3 rounded-[24px] border border-line bg-[linear-gradient(135deg,#fffdf9,#f4ede3)] px-5 py-5 shadow-[0_16px_40px_rgba(26,25,23,0.05)]">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <h1 className="h-page">{p.name}</h1>
          <div className="flex flex-wrap items-center gap-2"><StatusPill status={p.status} />{p.prevailing_wage && <span className="pill">Prevailing wage</span>}</div>
          {profile.role === "admin" && <Link href={`/projects/${p.id}/finance`} className="btn-ink w-full whitespace-nowrap px-3 text-[14px] sm:ml-auto sm:w-auto sm:px-5 sm:text-[15px]">Finance: SOV, change orders, pay apps</Link>}
        </div>
        <p className="mt-2 text-mut">{[p.job_no, p.client, p.location].filter(Boolean).join(" · ") || "No details yet"}</p>
      </div>
      <ScrollTabs label="Project sections" hint="Swipe sideways for more project tabs.">
        {TABS.map(([k, label]) => (
          <Link key={k} href={`/projects/${p.id}?tab=${k}`} className={`tab ${tab === k ? "tab-on" : ""}`}>
            {label}{k === "tasks" ? ` (${taskList.filter((t) => t.status !== "Done").length})` : k === "files" ? ` (${fileList.length})` : k === "reports" ? ` (${reportList.length})` : ""}
          </Link>))}
      </ScrollTabs>

      {tab === "overview" && (
        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_380px]">
          <div className="space-y-6">
            <section className="card grid gap-3 sm:grid-cols-3">
              <div><div className="label">Project manager</div>{name(p.pm_id)}</div>
              <div><div className="label">Superintendent</div>{name(p.super_id)}</div>
              <div><div className="label">Schedule</div>{fmtDate(p.start_date)} – {fmtDate(p.end_date)}</div>
              {office && <div><div className="label">Labor hours logged</div>{canReviewCrewTime(profile.role) ? `${laborHours.toFixed(1)} h` : "Restricted to the CEO"}</div>}
              {profile.role === "admin" && <>
                <div><div className="label">Contract value</div>{p.contract_value != null ? money(Number(p.contract_value), 0) : "Not entered"}</div>
                <div><div className="label">Cost budget</div>{p.budget != null ? money(Number(p.budget), 0) : "Not entered"}</div>
              </>}
              <div className="sm:col-span-3"><div className="label">Scope</div><p className="whitespace-pre-wrap">{p.description || "—"}</p></div>
              {p.bid_id && office && <div className="sm:col-span-3"><Link href={`/office/bids/${p.bid_id}`} className="text-bronze-deep underline">Open the original bid</Link></div>}
              <div><div className="label">Open tasks</div>{taskList.filter((t) => t.status !== "Done").length}</div>
              <div><div className="label">Daily reports</div>{reportList.length}</div>
              <div><div className="label">Team</div>{teamIds.size}</div>
            </section>
            <section className="card">
              <div className="flex items-baseline justify-between"><h2 className="h-sec">Latest daily reports</h2><Link href={`/projects/${p.id}/reports/new`} className="btn-bronze">New daily report</Link></div>
              <ul className="mt-3 divide-y divide-line">{reportList.slice(0, 5).map((r) => (
                <li key={r.id} className="py-2"><Link href={`/projects/${p.id}/reports/${r.id}`} className="font-semibold text-bronze-deep underline">{fmtDate(r.report_date)}</Link> <span className="text-mut">· {name(r.author_id)}{r.crew_count != null ? ` · crew ${r.crew_count}` : ""}</span><p className="line-clamp-2 text-[15px]">{r.work_performed}</p></li>))}
                {!reportList.length && <li className="py-2 text-mut">No daily reports yet.</li>}</ul>
            </section>
          </div>
          {office ? (
            <div className="grid content-start gap-4">
            <form action={saveProject} className="card grid content-start gap-3">
              <h2 className="h-sec">Edit project</h2>
              <input type="hidden" name="id" value={p.id} />
              <label className="label">Name<input name="name" defaultValue={p.name} required className="input" /></label>
              <label className="label">Status<select name="status" defaultValue={p.status} className="input">{PROJECT_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
              <label className="label">Job / contract no.<input name="job_no" defaultValue={p.job_no ?? ""} className="input" /></label>
              <label className="label">Client / agency<input name="client" defaultValue={p.client ?? ""} className="input" /></label>
              <label className="label">Location<input name="location" defaultValue={p.location ?? ""} className="input" /></label>
              <label className="label">Project manager<select name="pm_id" defaultValue={p.pm_id ?? ""} className="input"><option value="">—</option>{assignable.filter((x) => x.role !== "employee").map((x) => <option key={x.id} value={x.id}>{x.full_name || x.email}</option>)}</select></label>
              <label className="label">Superintendent / foreman<select name="super_id" defaultValue={p.super_id ?? ""} className="input"><option value="">—</option>{assignable.map((x) => <option key={x.id} value={x.id}>{x.full_name || x.email}</option>)}</select></label>
              <div className="grid grid-cols-2 gap-3">
                {profile.role === "admin" && <>
                <label className="label">Contract ($)<input name="contract_value" defaultValue={p.contract_value ?? ""} inputMode="decimal" className="input" /></label>
                <label className="label">Budget ($)<input name="budget" defaultValue={p.budget ?? ""} inputMode="decimal" className="input" /></label>
                </>}
                <label className="label">Start<input type="date" name="start_date" defaultValue={p.start_date ?? ""} className="input" /></label>
                <label className="label">Finish<input type="date" name="end_date" defaultValue={p.end_date ?? ""} className="input" /></label>
              </div>
              <label className="label">Scope<textarea name="description" rows={4} defaultValue={p.description ?? ""} className="input" /></label>
              <label className="flex items-center gap-2"><input type="checkbox" name="prevailing_wage" defaultChecked={p.prevailing_wage} className="h-5 w-5" /> Prevailing wage</label>
              <button className="btn-ink">Save project</button>
            </form>
            {profile.role === "admin" ? (
              <form action={saveProjectGeofence} className="card grid content-start gap-3">
                <h2 className="h-sec">Approved jobsite boundary</h2>
                <p className="text-[13px] text-mut">Enter the approved latitude, longitude, and radius. Do not guess coordinates from a street address. If no boundary is saved, punches are flagged for review and are not marked verified.</p>
                <input type="hidden" name="id" value={p.id} />
                <p className="text-[14px]">{approvedGeofence(p) ? `${p.geofence_label || "Approved boundary"} · ${p.geofence_lat}, ${p.geofence_lng} · ${p.geofence_radius_m} m` : "Geofence not set"}</p>
                <label className="label">Latitude<input name="geofence_lat" defaultValue={p.geofence_lat ?? ""} inputMode="decimal" className="input" /></label>
                <label className="label">Longitude<input name="geofence_lng" defaultValue={p.geofence_lng ?? ""} inputMode="decimal" className="input" /></label>
                <label className="label">Radius (meters)<input name="geofence_radius_m" defaultValue={p.geofence_radius_m ?? ""} inputMode="decimal" className="input" /></label>
                <label className="label">Label<input name="geofence_label" defaultValue={p.geofence_label ?? ""} className="input" placeholder="Approved jobsite boundary" /></label>
                <button className="btn-ink">Save approved boundary</button>
                {approvedGeofence(p) ? <button name="clear" value="yes" className="btn">Clear boundary</button> : null}
              </form>
            ) : (
              <section className="card"><h2 className="h-sec">Approved jobsite boundary</h2><p className="mt-2 text-mut">{approvedGeofence(p) ? "An approved boundary is on file. Only the CEO can change it." : "Geofence not set"}</p></section>
            )}
            </div>
          ) : (
            <section className="card content-start"><h2 className="h-sec">My tasks here</h2>
              <ul className="mt-2 divide-y divide-line">{taskList.filter((t) => t.assignee_id === profile.id && t.status !== "Done").map((t) => <li key={t.id} className="py-2"><Link href={`/tasks/${t.id}`} className="text-bronze-deep underline">{t.title}</Link> <span className="text-[13px] text-mut">{t.due_date ? `due ${fmtDate(t.due_date)}` : ""}</span></li>)}
                {!taskList.some((t) => t.assignee_id === profile.id && t.status !== "Done") && <li className="py-2 text-mut">Nothing assigned to you.</li>}</ul>
            </section>
          )}
        </div>
      )}

      {tab === "tasks" && (
        <div className="mt-6 space-y-6">
          <form action={createTask} className="card grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_150px_130px_auto]">
            <input type="hidden" name="project_id" value={p.id} />
            <label className="label">New task<input name="title" required maxLength={200} className="input" placeholder="Pothole repair at entrance, 3 locations" /></label>
            <label className="label">Assign to<select name="assignee_id" className="input" defaultValue=""><option value="">Unassigned</option>{assignable.filter((x) => office || teamIds.has(x.id)).map((x) => <option key={x.id} value={x.id}>{x.full_name || x.email}</option>)}</select></label>
            <label className="label">Due<input type="date" name="due_date" className="input" /></label>
            <label className="label">Priority<select name="priority" defaultValue="Normal" className="input">{["Low", "Normal", "High", "Urgent"].map((x) => <option key={x}>{x}</option>)}</select></label>
            <button className="btn-bronze">Add task</button>
            <label className="label sm:col-span-2 lg:col-span-5">Details (optional)<input name="description" className="input" /></label>
          </form>
          <RecordBoard empty="No tasks yet.">
            {taskList.map((t) => (
              <RecordCard key={t.id} title={<Link href={`/tasks/${t.id}`} className="text-bronze-deep underline">{t.title}</Link>} meta={name(t.assignee_id)} aside={<span className={t.due_date && t.due_date < today && t.status !== "Done" ? "font-semibold text-bronze-deep" : ""}>{fmtDate(t.due_date)}</span>}>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill status={t.priority} />
                  <StatusPill status={t.status} />
                  <form action={setTaskStatus} className="flex gap-2"><input type="hidden" name="id" value={t.id} /><select name="status" defaultValue={t.status} className="input min-h-9 w-auto py-1">{TASK_STATUSES.map((x) => <option key={x}>{x}</option>)}</select><button className="btn min-h-9">Set</button></form>
                </div>
              </RecordCard>
            ))}
          </RecordBoard>
        </div>
      )}

      {tab === "reports" && (
        <div className="mt-6">
          <Link href={`/projects/${p.id}/reports/new`} className="btn-bronze">New daily report</Link>
          <RecordBoard empty="No daily reports yet.">
            {reportList.map((r) => (
              <RecordCard key={r.id} title={<Link href={`/projects/${p.id}/reports/${r.id}`} className="text-bronze-deep underline">{fmtDate(r.report_date)}</Link>} meta={`${name(r.author_id)} · crew ${r.crew_count ?? "not entered"} · ${r.crew_hours ?? "hours not entered"}`} >
                {r.work_performed || "No work description"}
              </RecordCard>
            ))}
          </RecordBoard>
        </div>
      )}

      {tab === "files" && (
        <div className="mt-6 space-y-5">
          <section className="card"><h2 className="h-sec">Upload</h2><div className="mt-3"><FileUploader projectId={p.id} userId={profile.id} /></div></section>
          <section>
            <h2 className="h-sec">Photos and video</h2>
            <div className="mt-3">
              <MediaStage
                items={fileList.map((f) => ({ id: f.id, name: f.name, url: catalogKindFromPath(f.path) ? null : url(f.path), hint: f.category }))}
                empty="No project photos or videos are stored yet."
              />
            </div>
          </section>
          <RecordBoard empty="No files yet. Upload plans, specs, the contract, submittals and photos here.">
            {fileList.map((f) => {
              const catalog = catalogKindFromPath(f.path);
              const u = catalog ? null : url(f.path);
              return (
                <RecordCard key={f.id} title={catalog ? <CatalogFileLink path={f.path} name={f.name} fields={[f.description]} /> : u ? <a href={u} target="_blank" rel="noopener noreferrer" className="text-bronze-deep underline">{f.name}</a> : f.name} meta={`${f.category} · ${fmtDateTime(f.created_at)} · ${name(f.uploaded_by)}`} aside={f.size ? `${(f.size / 1048576).toFixed(1)} MB` : "Size not entered"}>
                  {f.daily_report_id ? <Link href={`/projects/${p.id}/reports/${f.daily_report_id}`} className="text-[13px] text-mut underline">daily report</Link> : null}
                  {(office || f.uploaded_by === profile.id) && <form action={deleteFile} className="mt-2"><input type="hidden" name="id" value={f.id} /><button className="text-sm text-mut underline hover:text-bronze">Delete</button></form>}
                </RecordCard>
              );
            })}
          </RecordBoard>
        </div>
      )}

      {tab === "team" && (
        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_380px]">
          <section className="card">
            <h2 className="h-sec">Team</h2>
            <ul className="mt-3 divide-y divide-line">
              {p.pm_id && <li className="py-2"><b>{name(p.pm_id)}</b> <span className="text-mut">· Project manager</span></li>}
              {p.super_id && <li className="py-2"><b>{name(p.super_id)}</b> <span className="text-mut">· Superintendent</span></li>}
              {(members ?? []).map((m) => (
                <li key={m.user_id} className="flex items-center justify-between gap-3 py-2">
                  <span><b>{name(m.user_id)}</b> <span className="text-mut">· {m.role} · {ROLE_LABEL[(staffRows.find((x) => x.id === m.user_id)?.role ?? "employee") as Role]}</span></span>
                  {canManageTeam && <form action={removeMember}><input type="hidden" name="project_id" value={p.id} /><input type="hidden" name="user_id" value={m.user_id} /><button className="text-sm text-mut underline hover:text-bronze">Remove</button></form>}
                </li>))}
              {!members?.length && <li className="py-2 text-mut">No crew assigned yet. Crew members see this project, its tasks, reports and files.</li>}
            </ul>
          </section>
          {canManageTeam && (
            <form action={addMember} className="card grid content-start gap-3">
              <h2 className="h-sec">Add to team</h2>
              <input type="hidden" name="project_id" value={p.id} />
              <label className="label">Person<select name="user_id" required className="input" defaultValue="">{[<option key="" value="" disabled>Select…</option>, ...assignable.filter((x) => !teamIds.has(x.id)).map((x) => <option key={x.id} value={x.id}>{x.full_name || x.email}</option>)]}</select></label>
              <label className="label">Role on project<select name="role" defaultValue="Crew" className="input">{MEMBER_ROLES.map((r) => <option key={r}>{r}</option>)}</select></label>
              <button className="btn-ink">Add</button>
              <p className="text-[13px] text-mut">They get a notification and can open the project from their dashboard.</p>
            </form>
          )}
        </div>
      )}

      {tab === "timeline" && (
        <section className="card mt-6">
          <h2 className="h-sec">Project activity</h2>
          <ol className="mt-3 space-y-3">
            {[
              { id: "created", at: p.created_at, title: `Project opened · ${p.status}`, href: `/projects/${p.id}` },
              ...reportList.map((r) => ({ id: `r-${r.id}`, at: r.created_at, title: `Daily report · ${fmtDate(r.report_date)}`, href: `/projects/${p.id}/reports/${r.id}` })),
              ...fileList.map((f) => ({ id: `f-${f.id}`, at: f.created_at, title: `${f.category}: ${f.name}`, href: `/projects/${p.id}?tab=files` })),
              ...taskList.map((t) => ({ id: `t-${t.id}`, at: t.updated_at || t.created_at, title: `Task · ${t.title} · ${t.status}`, href: `/tasks/${t.id}` })),
            ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 40).map((item) => (
              <li key={item.id} className="border-l-2 border-line pl-3">
                <Link href={item.href} className="text-[13px] font-medium text-ink hover:text-bronze-deep">{item.title}</Link>
                <div className="text-[12px] text-mut">{fmtDateTime(item.at)}</div>
              </li>
            ))}
            {!reportList.length && !fileList.length && !taskList.length && <li className="text-[14px] text-mut">No project activity recorded yet.</li>}
          </ol>
        </section>
      )}
    </div>
  );
}
