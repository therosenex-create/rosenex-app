import Link from "next/link";
import { FINANCE, requireRole } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { dirDisplayStatus, type CompanyDoc } from "@/lib/compliance";
import {
  CASE_AGENCIES, CASE_STATUSES, DIR_REG_STATUSES, ECPR_STATUSES, matchesQuery,
  type DirCase, type DirRegistration, type EcprSubmission,
} from "@/lib/business";
import Flash from "@/components/Flash";
import { Kpi, KpiRow } from "@/components/ui";
import OfficeFileAttach from "@/components/OfficeFileAttach";
import { ModuleFileLink } from "@/components/CatalogFileLink";
import { isStoredObjectPath } from "@/lib/driveLinks";
import { saveDirCase, saveEcpr, saveRegistration } from "./actions";
import { RecordBoard, RecordCard } from "@/components/RecordBoard";
import RingStat from "@/components/RingStat";

const TABS = [
  ["registrations", "DIR registrations"],
  ["ecpr", "eCPR submissions"],
  ["cases", "DLSE / compliance"],
] as const;

export default async function DirDesk({ searchParams }: PageProps<"/office/dir">) {
  const sp = await searchParams;
  const tab = TABS.some(([id]) => id === sp.tab) ? String(sp.tab) : "registrations";
  const q = typeof sp.q === "string" ? sp.q.toLowerCase() : "";
  const status = typeof sp.status === "string" ? sp.status : "";
  const { supabase } = await requireRole(FINANCE);
  const [{ data: regs }, { data: ecp }, { data: cases }, { data: jobs }, { data: company }] = await Promise.all([
    supabase.from("dir_registrations").select("*").order("expires_on", { ascending: true, nullsFirst: false }),
    supabase.from("dir_ecpr_submissions").select("*").order("week_ending", { ascending: false }).limit(300),
    supabase.from("dir_compliance_cases").select("*").order("notice_date", { ascending: false, nullsFirst: false }),
    supabase.from("jobs").select("id,name").order("name"),
    supabase.from("company_documents").select("*").eq("category", "DIR / prevailing wage").order("expires_on"),
  ]);
  const registrations = (regs ?? []) as DirRegistration[];
  const submissions = (ecp ?? []) as EcprSubmission[];
  const caseRows = (cases ?? []) as DirCase[];
  const companyDir = (company ?? []) as CompanyDoc[];
  const jobName = (id: string | null) => jobs?.find((j) => j.id === id)?.name ?? "—";
  const shownRegs = registrations.filter((r) => matchesQuery(q, r.registration_no, r.legal_name, r.status, r.notes) && (!status || r.status === status));
  const shownEcpr = submissions.filter((r) => matchesQuery(q, r.status, r.confirmation_ref, r.filing_ref, r.notes, jobName(r.project_id)) && (!status || r.status === status));
  const shownCases = caseRows.filter((r) => matchesQuery(q, r.case_number, r.agency, r.status, r.summary, jobName(r.project_id)) && (!status || r.status === status));
  const paths = [...registrations, ...submissions, ...caseRows].map((r) => r.storage_path).filter(isStoredObjectPath);
  const signed = paths.length ? (await supabase.storage.from("dir-docs").createSignedUrls(paths, 120)).data ?? [] : [];
  const fileUrl = (path: string | null) => (path ? signed.find((x) => x.path === path)?.signedUrl : null);
  const companyPaths = companyDir.map((d) => d.path).filter(Boolean) as string[];
  const companySigned = companyPaths.length ? (await supabase.storage.from("company-docs").createSignedUrls(companyPaths, 120)).data ?? [] : [];

  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Compliance</p>
      <h1 className="h-page mt-1">DIR records</h1>
      <p className="mt-2 max-w-2xl text-mut">Public works registration, certified payroll (eCPR) submissions, and DLSE / labor-enforcement cases. Pay amounts stay in QuickBooks. Company DIR files already in Compliance remain listed here.</p>
      <Flash sp={sp} />
      <div className="mt-5 grid gap-3 md:grid-cols-3">
        <RingStat label="Registrations" value={String(registrations.length)} hint="Stored DIR registrations" pct={null} />
        <RingStat label="Open cases" value={String(caseRows.filter((c) => !["Closed", "Settled"].includes(c.status)).length)} hint={`${caseRows.length} cases on file`} pct={caseRows.length ? caseRows.filter((c) => !["Closed", "Settled"].includes(c.status)).length / caseRows.length : null} />
        <RingStat label="eCPR rows" value={String(submissions.length)} hint="Stored certified payroll submissions" pct={null} />
      </div>
      <KpiRow>
        <Kpi label="Registrations" value={String(registrations.length)} />
        <Kpi label="eCPR rows" value={String(submissions.length)} />
        <Kpi label="Open cases" value={String(caseRows.filter((c) => !["Closed", "Settled"].includes(c.status)).length)} tone={caseRows.some((c) => c.status === "Open") ? "bronze" : undefined} />
        <Kpi label="Compliance DIR files" value={String(companyDir.length)} />
      </KpiRow>
      <div className="mt-6 flex flex-wrap gap-1 border-b border-line">
        {TABS.map(([id, label]) => (
          <Link key={id} href={`/office/dir?tab=${id}`} className={`tab ${tab === id ? "tab-on" : ""}`}>{label}</Link>
        ))}
      </div>
      <form className="mt-4 flex flex-wrap items-end gap-2">
        <input type="hidden" name="tab" value={tab} />
        <label className="label w-72">Search<input name="q" defaultValue={q} className="input" placeholder="Number, project, status, reference" /></label>
        {tab === "registrations" && <label className="label">Status<select name="status" defaultValue={status} className="input"><option value="">All</option>{DIR_REG_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>}
        {tab === "ecpr" && <label className="label">Status<select name="status" defaultValue={status} className="input"><option value="">All</option>{ECPR_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>}
        {tab === "cases" && <label className="label">Status<select name="status" defaultValue={status} className="input"><option value="">All</option>{CASE_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>}
        <button className="btn">Filter</button>
      </form>

      {tab === "registrations" && (
        <>
          <form action={saveRegistration} className="card mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <h2 className="h-sec sm:col-span-2 lg:col-span-4">Add a DIR registration</h2>
            <label className="label">Registration no *<input name="registration_no" required className="input" /></label>
            <label className="label">Legal name<input name="legal_name" className="input" defaultValue="Rosenex" /></label>
            <label className="label">Issued<input type="date" name="issued_on" className="input" /></label>
            <label className="label">Expires<input type="date" name="expires_on" className="input" /></label>
            <label className="label">Status<select name="status" className="input">{DIR_REG_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
            <label className="label lg:col-span-2">Notes<input name="notes" className="input" /></label>
            <label className="label">Source system<input name="source_system" className="input" /></label>
            <label className="label">Source id<input name="source_id" className="input" /></label>
            <div className="flex items-end"><button className="btn-ink">Save registration</button></div>
          </form>
          <div className="mt-4 space-y-3">{shownRegs.map((r) => {
            const exp = dirDisplayStatus(r.expires_on, r.confirmed_renewal_on);
            const shownExpiry = r.confirmed_renewal_on || r.expires_on;
            return (
              <article key={r.id} className="card">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <b className="text-ink">{r.registration_no}</b>
                  <span className={exp.tone}>{exp.status === exp.text ? exp.status : `${exp.status} · ${exp.text}`}{shownExpiry ? ` · ${fmtDate(shownExpiry)}` : ""}</span>
                </div>
                <p className="mt-1 text-[15px]">{r.legal_name ?? "Rosenex"}{r.notes ? ` · ${r.notes}` : ""}</p>
                {r.confirmation_source && <p className="mt-1 text-[13px] text-mut">{r.confirmation_source}</p>}
                {r.status && r.status !== exp.status && <p className="mt-1 text-[13px] text-mut">Stored label {r.status} is not used for display.</p>}
                <ModuleFileLink path={r.storage_path} name={r.file_name ?? "registration"} fields={[r.notes]} signedUrl={fileUrl(r.storage_path)}
                  missing={<OfficeFileAttach bucket="dir-docs" table="dir_registrations" id={r.id} pathPrefix={`registrations/${r.id}`} />} />
              </article>
            );
          })}{!shownRegs.length && <p className="text-mut">No registrations match.</p>}</div>
          {!!companyDir.length && (
            <section className="mt-8">
              <h2 className="h-sec">DIR files already in Compliance</h2>
              <ul className="mt-3 divide-y divide-line">{companyDir.map((d) => {
                const href = d.path ? companySigned.find((x) => x.path === d.path)?.signedUrl : null;
                return <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-2"><span>{d.name} · {d.number ?? "No number"}</span>{href ? <a className="btn" href={href} target="_blank" rel="noreferrer">Open</a> : <span className="text-mut">No file</span>}</li>;
              })}</ul>
            </section>
          )}
        </>
      )}

      {tab === "ecpr" && (
        <>
          <form action={saveEcpr} className="card mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <h2 className="h-sec sm:col-span-2 lg:col-span-4">Record an eCPR submission</h2>
            <label className="label">Project *<select name="project_id" required className="input"><option value="">Choose</option>{(jobs ?? []).map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}</select></label>
            <label className="label">Week ending *<input type="date" name="week_ending" required className="input" /></label>
            <label className="label">Status<select name="status" className="input">{ECPR_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
            <label className="label">Confirmation<input name="confirmation_ref" className="input" /></label>
            <label className="label">Filing ref<input name="filing_ref" className="input" /></label>
            <label className="label lg:col-span-2">Notes<input name="notes" className="input" /></label>
            <label className="label">Source system<input name="source_system" className="input" /></label>
            <label className="label">Source id<input name="source_id" className="input" /></label>
            <div className="flex items-end"><button className="btn-ink">Save submission</button></div>
          </form>
          <RecordBoard empty="No eCPR submissions match.">
            {shownEcpr.map((r) => (
              <RecordCard key={r.id} title={jobName(r.project_id)} meta={`Week ending ${fmtDate(r.week_ending)} · ${r.status}`} aside={r.confirmation_ref ?? "No confirmation"}>
                <p className="text-mut">Filing {r.filing_ref ?? "not entered"}</p>
                <ModuleFileLink path={r.storage_path} name={r.file_name ?? "eCPR"} fields={[r.notes]} signedUrl={fileUrl(r.storage_path)}
                  missing={<OfficeFileAttach bucket="dir-docs" table="dir_ecpr_submissions" id={r.id} pathPrefix={`ecpr/${r.id}`} />} />
              </RecordCard>
            ))}
          </RecordBoard>
        </>
      )}

      {tab === "cases" && (
        <>
          <form action={saveDirCase} className="card mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <h2 className="h-sec sm:col-span-2 lg:col-span-4">Add a DLSE / compliance case</h2>
            <label className="label">Case number *<input name="case_number" required className="input" /></label>
            <label className="label">Agency<select name="agency" className="input">{CASE_AGENCIES.map((s) => <option key={s}>{s}</option>)}</select></label>
            <label className="label">Project<select name="project_id" className="input"><option value="">None</option>{(jobs ?? []).map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}</select></label>
            <label className="label">Status<select name="status" className="input">{CASE_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
            <label className="label">Notice date<input type="date" name="notice_date" className="input" /></label>
            <label className="label">Response due<input type="date" name="response_due" className="input" /></label>
            <label className="label">Response filed<input type="date" name="response_date" className="input" /></label>
            <label className="label lg:col-span-2">Summary<textarea name="summary" rows={2} className="input" /></label>
            <label className="label">Source system<input name="source_system" className="input" /></label>
            <label className="label">Source id<input name="source_id" className="input" /></label>
            <div className="flex items-end"><button className="btn-ink">Save case</button></div>
          </form>
          <div className="mt-4 space-y-3">{shownCases.map((c) => (
            <article key={c.id} className="card">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <b className="text-ink">{c.case_number}</b>
                <span className="text-[13px] text-mut">{c.agency} · {c.status} · {jobName(c.project_id)}</span>
              </div>
              <p className="mt-1 text-[15px]">{c.summary ?? "No summary"} </p>
              <p className="mt-1 text-[13px] text-mut">Notice {fmtDate(c.notice_date)} · response due {fmtDate(c.response_due)} · filed {fmtDate(c.response_date)}</p>
              <ModuleFileLink path={c.storage_path} name={c.file_name ?? "case"} fields={[c.summary]} signedUrl={fileUrl(c.storage_path)}
                missing={<OfficeFileAttach bucket="dir-docs" table="dir_compliance_cases" id={c.id} pathPrefix={`cases/${c.id}`} />} />
            </article>
          ))}{!shownCases.length && <p className="text-mut">No cases match.</p>}</div>
        </>
      )}
    </div>
  );
}
