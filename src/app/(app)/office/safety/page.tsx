import Link from "next/link";
import { OFFICE, requireRole } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import {
  ARCHIVE_FORM_TYPES, INCIDENT_SEVERITY, INCIDENT_STATUSES, INCIDENT_TYPES,
  INSPECTION_RESULTS, INSPECTION_TYPES, matchesQuery,
  type SafetyArchive, type SafetyIncident, type SafetyInspection, type SafetyTraining,
} from "@/lib/business";
import Flash from "@/components/Flash";
import { Kpi, KpiRow } from "@/components/ui";
import OfficeFileAttach from "@/components/OfficeFileAttach";
import { ModuleFileLink } from "@/components/CatalogFileLink";
import { isStoredObjectPath } from "@/lib/driveLinks";
import SafetyArchiveForm from "./SafetyArchiveForm";
import { saveIncident, saveInspection, saveTraining, updateIncidentStatus } from "./actions";
import { loadDirectory } from "@/lib/directory";
import { SAFETY_RECORDS_RESTRICTED } from "@/lib/crewAccess";
import ScrollTabs from "@/components/ScrollTabs";
import MediaStage from "@/components/MediaStage";
import { CountBars } from "@/components/dashboard/Charts";

const TABS = [
  ["incidents", "Incidents"],
  ["training", "Training"],
  ["inspections", "Inspections"],
  ["archive", "Historical signed forms"],
] as const;

export default async function SafetyDesk({ searchParams }: PageProps<"/office/safety">) {
  const sp = await searchParams;
  const tab = TABS.some(([id]) => id === sp.tab) ? String(sp.tab) : "incidents";
  const q = typeof sp.q === "string" ? sp.q.toLowerCase() : "";
  const { supabase, profile } = await requireRole(OFFICE);
  const safetyRecordsVisible = profile.role !== "executive";
  const [{ data: incidents }, { data: training }, { data: inspections }, { data: archives }, { data: jobs }, { data: people }, { data: liveForms }, { data: talks }, signatures] = await Promise.all([
    supabase.from("safety_incidents").select("*").order("incident_date", { ascending: false }).limit(300),
    supabase.from("safety_training_records").select("*").order("completed_on", { ascending: false }).limit(300),
    supabase.from("safety_inspections").select("*").order("inspection_date", { ascending: false }).limit(300),
    supabase.from("safety_form_archives").select("*").order("form_date", { ascending: false }).limit(300),
    supabase.from("jobs").select("id,name").order("name"),
    loadDirectory(supabase).then((data) => ({ data })),
    supabase.from("safety_forms").select("id, form_type, form_date, description, project_id").order("form_date", { ascending: false }).limit(20),
    supabase.from("toolbox_talks").select("id, topic, talk_date, project_id").order("talk_date", { ascending: false }).limit(20),
    supabase.from("toolbox_signatures").select("talk_id"),
  ]);
  const signatureCount = (talkId: string) => (signatures.data ?? []).filter((s) => s.talk_id === talkId).length;
  const incidentRows = (incidents ?? []) as SafetyIncident[];
  const trainingRows = (training ?? []) as SafetyTraining[];
  const inspectionRows = (inspections ?? []) as SafetyInspection[];
  const archiveRows = (archives ?? []) as SafetyArchive[];
  const jobName = (id: string | null) => jobs?.find((j) => j.id === id)?.name ?? "—";
  const person = (id: string | null) => { const p = people?.find((x) => x.id === id); return p?.full_name || p?.email || "—"; };
  const staff = (people ?? []).filter((p) => p.access_state !== "former");
  const shownIncidents = incidentRows.filter((r) => matchesQuery(q, r.incident_type, r.severity, r.status, r.description, jobName(r.project_id), person(r.employee_id)));
  const shownTraining = trainingRows.filter((r) => matchesQuery(q, r.course, r.provider, r.notes, person(r.employee_id)));
  const shownInspections = inspectionRows.filter((r) => matchesQuery(q, r.inspection_type, r.result, r.inspector, r.findings, jobName(r.project_id)));
  const shownArchive = archiveRows.filter((r) => matchesQuery(q, r.form_type, r.description, r.file_name, jobName(r.project_id)));
  const paths = [...incidentRows, ...trainingRows, ...inspectionRows, ...archiveRows].map((r) => r.storage_path).filter(isStoredObjectPath);
  const signed = paths.length ? (await supabase.storage.from("safety-archive").createSignedUrls(paths, 120)).data ?? [] : [];
  const fileUrl = (path: string | null) => (path ? signed.find((x) => x.path === path)?.signedUrl : null);

  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Office records</p>
      <h1 className="h-page mt-1">Safety records</h1>
      <p className="mt-2 max-w-2xl text-mut">Incident, training, and inspection registers, plus historical signed forms. Live toolbox talks and safety forms still require a signature in the app and are listed below.</p>
      <Flash sp={sp} />
      {safetyRecordsVisible && incidentRows.length ? <div className="mt-5"><div className="flex justify-between text-[13px] text-mut"><span>Closed incidents</span><span>{incidentRows.filter((i) => i.status === "Closed").length} of {incidentRows.length}</span></div><div className="mt-1 h-2 overflow-hidden rounded-full bg-paper-2"><div className="h-full rounded-full bg-ok" style={{ width: `${Math.round((incidentRows.filter((i) => i.status === "Closed").length / incidentRows.length) * 100)}%` }} /></div></div> : null}
      <KpiRow>
        <Kpi label="Open incidents" value={safetyRecordsVisible ? String(incidentRows.filter((i) => i.status !== "Closed").length) : "Restricted"} />
        <Kpi label="Training records" value={safetyRecordsVisible ? String(trainingRows.length) : "Restricted"} />
        <Kpi label="Inspections" value={safetyRecordsVisible ? String(inspectionRows.length) : "Restricted"} />
        <Kpi label="Archived signed forms" value={safetyRecordsVisible ? String(archiveRows.length) : "Restricted"} />
        <Kpi label="Live safety forms" value={safetyRecordsVisible ? String(liveForms?.length ?? 0) : "Restricted"} />
        <Kpi label="Recent toolbox talks" value={safetyRecordsVisible ? String(talks?.length ?? 0) : "Restricted"} />
      </KpiRow>
      {safetyRecordsVisible ? <section className="card mt-6"><h2 className="h-sec">Stored safety records</h2><p className="mt-1 text-[13px] text-mut">Counts come from stored safety registers.</p><div className="mt-3"><CountBars rows={[
        { key: "incidents", label: "Incidents", count: incidentRows.length },
        { key: "training", label: "Training", count: trainingRows.length },
        { key: "inspections", label: "Inspections", count: inspectionRows.length },
        { key: "archive", label: "Archived signed forms", count: archiveRows.length },
      ].filter((row) => row.count > 0)} empty="No stored safety records." /></div></section> : null}
      {safetyRecordsVisible && inspectionRows.length ? <section className="card mt-4"><h2 className="h-sec">Inspections by result</h2><p className="mt-1 text-[13px] text-mut">Counts come from stored inspection results.</p><div className="mt-3"><CountBars rows={[...new Set(inspectionRows.map((row) => row.result || "Result not entered"))].map((result) => ({ key: result, label: result, count: inspectionRows.filter((row) => (row.result || "Result not entered") === result).length }))} empty="No stored inspection results." /></div></section> : null}
      <ScrollTabs label="Safety sections" hint="Swipe sideways for Historical signed forms and the other safety tabs.">
        {TABS.map(([id, label]) => (
          <Link key={id} href={`/office/safety?tab=${id}`} className={`tab ${tab === id ? "tab-on" : ""}`}>{label}</Link>
        ))}
      </ScrollTabs>
      <form className="mt-4 flex flex-wrap items-end gap-2">
        <input type="hidden" name="tab" value={tab} />
        <label className="label w-72">Search<input name="q" defaultValue={q} className="input" placeholder="Project, person, type, notes" /></label>
        <button className="btn">Search</button>
      </form>

      {tab === "incidents" && !safetyRecordsVisible && <p className="mt-6 text-[15px] text-mut">{SAFETY_RECORDS_RESTRICTED}</p>}
      {tab === "incidents" && safetyRecordsVisible && (
        <>
          <form action={saveIncident} className="card mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <h2 className="h-sec sm:col-span-2 lg:col-span-4">Record an incident</h2>
            <label className="label">Date *<input type="date" name="incident_date" required className="input" /></label>
            <label className="label">Type *<select name="incident_type" className="input">{INCIDENT_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label className="label">Severity<select name="severity" className="input">{INCIDENT_SEVERITY.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label className="label">Status<select name="status" className="input">{INCIDENT_STATUSES.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label className="label">Project<select name="project_id" className="input"><option value="">None</option>{(jobs ?? []).map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}</select></label>
            <label className="label">Employee<select name="employee_id" className="input"><option value="">None</option>{staff.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}</select></label>
            <label className="label sm:col-span-2 lg:col-span-4">What happened *<textarea name="description" required rows={3} className="input" /></label>
            <label className="label sm:col-span-2 lg:col-span-4">Corrective action<textarea name="corrective_action" rows={2} className="input" /></label>
            <div className="flex items-end"><button className="btn-ink">Save incident</button></div>
          </form>
          <div className="mt-4 space-y-3">{shownIncidents.map((r) => (
            <article key={r.id} className="card">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <b className="text-ink">{r.incident_type}</b>
                <span className="text-[13px] text-mut">{fmtDate(r.incident_date)} · {r.severity} · {r.status}</span>
              </div>
              <p className="mt-1 text-[15px]">{r.description}</p>
              <p className="mt-1 text-[13px] text-mut">{jobName(r.project_id)} · {person(r.employee_id)}{r.corrective_action ? ` · ${r.corrective_action}` : ""}</p>
              {profile.role === "admin" && (
                <form action={updateIncidentStatus} className="mt-3 flex flex-wrap items-end gap-2">
                  <input type="hidden" name="id" value={r.id} />
                  <label className="label">Status<select name="status" defaultValue={r.status} className="input">{INCIDENT_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
                  <button className="btn">Save status</button>
                </form>
              )}
              <ModuleFileLink path={r.storage_path} name={r.file_name ?? "incident"} fields={[r.description]} signedUrl={fileUrl(r.storage_path)}
                missing={<OfficeFileAttach bucket="safety-archive" table="safety_incidents" id={r.id} pathPrefix={`incidents/${r.id}`} />} />
            </article>
          ))}{!shownIncidents.length && <p className="text-mut">No incidents match.</p>}</div>
        </>
      )}

      {tab === "training" && !safetyRecordsVisible && <p className="mt-6 text-[15px] text-mut">{SAFETY_RECORDS_RESTRICTED}</p>}
      {tab === "training" && safetyRecordsVisible && (
        <>
          <form action={saveTraining} className="card mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <h2 className="h-sec sm:col-span-2 lg:col-span-4">Add a training record</h2>
            <label className="label">Employee *<select name="employee_id" required className="input"><option value="">Choose</option>{staff.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}</select></label>
            <label className="label">Course *<input name="course" required className="input" /></label>
            <label className="label">Provider<input name="provider" className="input" /></label>
            <label className="label">Completed *<input type="date" name="completed_on" required className="input" /></label>
            <label className="label">Expires<input type="date" name="expires_on" className="input" /></label>
            <label className="label lg:col-span-2">Notes<input name="notes" className="input" /></label>
            <div className="flex items-end"><button className="btn-ink">Save training</button></div>
          </form>
          <div className="mt-4">
            <MediaStage
              items={shownTraining.map((r) => ({ id: r.id, name: r.file_name ?? r.course, url: fileUrl(r.storage_path) ?? null, hint: `${person(r.employee_id)} · ${r.course}` }))}
              empty="No training video or photo is stored yet."
            />
          </div>
          <div className="mt-4 grid gap-3">
            {shownTraining.map((r) => (
              <article key={r.id} className="card">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <b>{r.course}</b>
                  <span className="text-[13px] text-mut">{person(r.employee_id)} · completed {fmtDate(r.completed_on)} · expires {fmtDate(r.expires_on)}</span>
                </div>
                {r.provider ? <p className="mt-1 text-[13px] text-mut">{r.provider}</p> : null}
                <ModuleFileLink path={r.storage_path} name={r.file_name ?? "training"} fields={[r.notes]} signedUrl={fileUrl(r.storage_path)}
                  missing={<OfficeFileAttach bucket="safety-archive" table="safety_training_records" id={r.id} pathPrefix={`training/${r.id}`} />} />
              </article>
            ))}
            {!shownTraining.length && <p className="text-mut">No training records match.</p>}
          </div>
        </>
      )}

      {tab === "inspections" && !safetyRecordsVisible && <p className="mt-6 text-[15px] text-mut">{SAFETY_RECORDS_RESTRICTED}</p>}
      {tab === "inspections" && safetyRecordsVisible && (
        <>
          <form action={saveInspection} className="card mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <h2 className="h-sec sm:col-span-2 lg:col-span-4">Add an inspection</h2>
            <label className="label">Date *<input type="date" name="inspection_date" required className="input" /></label>
            <label className="label">Type<select name="inspection_type" className="input">{INSPECTION_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label className="label">Result<select name="result" className="input">{INSPECTION_RESULTS.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label className="label">Inspector<input name="inspector" className="input" /></label>
            <label className="label">Project<select name="project_id" className="input"><option value="">None</option>{(jobs ?? []).map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}</select></label>
            <label className="label sm:col-span-2 lg:col-span-3">Findings<textarea name="findings" rows={2} className="input" /></label>
            <div className="flex items-end"><button className="btn-ink">Save inspection</button></div>
          </form>
          <div className="mt-4 space-y-3">{shownInspections.map((r) => (
            <article key={r.id} className="card">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <b className="text-ink">{r.inspection_type}</b>
                <span className="text-[13px] text-mut">{fmtDate(r.inspection_date)} · {r.result} · {jobName(r.project_id)}</span>
              </div>
              <p className="mt-1 text-[15px]">{r.findings ?? "No findings recorded"}{r.inspector ? ` · ${r.inspector}` : ""}</p>
              <ModuleFileLink path={r.storage_path} name={r.file_name ?? "inspection"} fields={[r.notes, r.description, r.findings]} signedUrl={fileUrl(r.storage_path)}
                missing={<OfficeFileAttach bucket="safety-archive" table="safety_inspections" id={r.id} pathPrefix={`inspections/${r.id}`} />} />
            </article>
          ))}{!shownInspections.length && <p className="text-mut">No inspections match.</p>}</div>
        </>
      )}

      {tab === "archive" && !safetyRecordsVisible && <p className="mt-6 text-[15px] text-mut">{SAFETY_RECORDS_RESTRICTED}</p>}
      {tab === "archive" && safetyRecordsVisible && (
        <>
          <SafetyArchiveForm jobs={(jobs ?? []).map((j) => ({ id: j.id, name: j.name }))} types={[...ARCHIVE_FORM_TYPES]} />
          <div className="mt-4 space-y-3">{shownArchive.map((r) => (
            <article key={r.id} className="card">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <b className="text-ink">{r.form_type}</b>
                <span className="text-[13px] text-mut">{fmtDate(r.form_date)} · {jobName(r.project_id)}</span>
              </div>
              <p className="mt-1 text-[15px]">{r.description ?? r.file_name}</p>
              <ModuleFileLink path={r.storage_path} name={r.file_name} fields={[r.description]} signedUrl={fileUrl(r.storage_path)}
                missing={<span className="text-mut">File not available</span>} />
            </article>
          ))}{!shownArchive.length && <p className="text-mut">No archived signed forms match.</p>}</div>
        </>
      )}

      <section className="mt-10">
        <h2 className="h-sec">Live safety forms and toolbox talks</h2>
        {!safetyRecordsVisible ? <p className="mt-3 text-[15px] text-mut">{SAFETY_RECORDS_RESTRICTED}</p> : <>
        <p className="mt-1 text-[15px] text-mut">These stay on the project safety tab. A live form still needs the author&apos;s signature. Historical signed files belong in the archive tab.</p>
        <ul className="mt-3 divide-y divide-line">
          {(liveForms ?? []).map((f) => (
            <li key={f.id} className="py-2"><b>{f.form_type}</b> <span className="text-mut">{fmtDate(f.form_date)} · {jobName(f.project_id)} · {f.description}</span></li>
          ))}
          {(talks ?? []).map((t) => (
            <li key={t.id} className="py-2"><b>Toolbox talk</b> <span className="text-mut">{fmtDate(t.talk_date)} · {jobName(t.project_id)} · {t.topic} · {signatureCount(t.id)} signed</span></li>
          ))}
          {!liveForms?.length && !talks?.length && <li className="py-2 text-mut">No live safety forms or toolbox talks yet.</li>}
        </ul>
        </>}
      </section>
    </div>
  );
}
