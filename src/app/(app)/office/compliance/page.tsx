import { OFFICE, requireRole, isAssignableStaff } from "@/lib/auth";
import { CONFIDENTIAL_DOCS_RESTRICTED, EMPLOYEE_DOC_VISIBILITY } from "@/lib/crewAccess";
import { fmtDate } from "@/lib/format";
import { daysLeft, expiryLabel, libraryCategories, type CompanyDoc } from "@/lib/compliance";
import Flash from "@/components/Flash";
import { Kpi, KpiRow } from "@/components/ui";
import RingStat from "@/components/RingStat";
import DocForm from "./DocForm";
import ComplianceDocs from "./ComplianceDocs";
import { reviewEmployeeDocument, runReminders } from "./actions";
import { type CompanyDocVersion } from "@/lib/compliance";
import { RESTRICTED_DOC_CATEGORIES, type EmployeeDoc } from "@/lib/employeeDocs";
import { loadDirectory } from "@/lib/directory";

export default async function Compliance({ searchParams }: PageProps<"/office/compliance">) {
  const sp = await searchParams;
  const { supabase, profile } = await requireRole(OFFICE);
  const canWrite = profile.role === "admin";
  const [{ data }, { data: people }, uploaded, versions] = await Promise.all([
    supabase.from("company_documents").select("*").order("expires_on", { ascending: true, nullsFirst: false }),
    loadDirectory(supabase).then((data) => ({ data })),
    supabase.from("employee_documents").select("id, owner_id, category, name, issuer, document_number, issued_on, expires_on, storage_path, file_name, status, replaces_id, review_note, created_at").order("created_at", { ascending: false }),
    supabase.from("company_document_versions").select("id, document_id, version_no, path, file_name, notes, created_at").order("version_no", { ascending: false }),
  ]);
  const versionRows = (versions.data ?? []) as CompanyDocVersion[];
  const docs = (data ?? []) as CompanyDoc[];
  const personal = (uploaded.data ?? []) as EmployeeDoc[];
  const paths = docs.filter((d) => d.path).map((d) => d.path!);
  const personalPaths = personal.map((d) => d.storage_path);
  const [signed, personalSigned] = await Promise.all([
    paths.length ? supabase.storage.from("company-docs").createSignedUrls(paths, 3600) : Promise.resolve({ data: [] as { path: string | null; signedUrl: string }[] }),
    personalPaths.length ? supabase.storage.from("employee-docs").createSignedUrls(personalPaths, 60) : Promise.resolve({ data: [] as { path: string | null; signedUrl: string }[] }),
  ]);
  const url = (p: string | null) => (p ? signed.data?.find((x) => x.path === p)?.signedUrl ?? null : null);
  const personalUrl = (p: string) => personalSigned.data?.find((x) => x.path === p)?.signedUrl ?? null;
  const person = (id: string | null) => { if (!id) return "Company"; const p = people?.find((x) => x.id === id); return p?.full_name || p?.email || "Former staff"; };
  const list = people?.filter(isAssignableStaff).map((p) => ({ id: p.id, label: p.full_name || p.email || "Staff" })) ?? [];
  const left = docs.map((d) => daysLeft(d.expires_on));
  const expired = left.filter((d) => d != null && d < 0).length;
  const soon = left.filter((d) => d != null && d >= 0 && d <= 30).length;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Office records</p>
          <h1 className="h-page mt-1">Compliance</h1>
          <p className="mt-2 max-w-2xl text-mut">Licenses, insurance, bonds, DIR registration and crew certifications. Reminders go out 60, 30 and 7 days before expiry.</p>
        </div>
        <form action={runReminders}><button className="btn">Send due reminders now</button></form>
      </div>
      <Flash sp={sp} />
      {profile.role === "admin" ? (<>
      <div className="mt-5 grid gap-3 md:grid-cols-3">
        <RingStat label="Current documents" value={String(docs.length - expired)} hint={`${docs.length} company documents on file`} pct={docs.length ? (docs.length - expired) / docs.length : null} />
        <RingStat label="With a stored file" value={String(docs.filter((d) => d.path).length)} hint="From stored file paths" pct={docs.length ? docs.filter((d) => d.path).length / docs.length : null} />
        <RingStat label="Expiring in 30 days" value={String(soon)} hint="From stored expiry dates" pct={null} />
      </div>
      <KpiRow>
        <Kpi label="Documents" value={String(docs.length)} />
        <Kpi label="Expired" value={String(expired)} tone={expired ? "bronze" : undefined} />
        <Kpi label="Expiring in 30 days" value={String(soon)} tone={soon ? "bronze" : undefined} />
        <Kpi label="Crew certifications" value={String(docs.filter((d) => d.holder_id).length)} />
        <Kpi label="Company documents" value={String(docs.filter((d) => !d.holder_id).length)} />
        <Kpi label="Missing a file" value={String(docs.filter((d) => !d.path).length)} />
      </KpiRow>
      </>) : <p className="mt-4 text-[15px] text-mut">{CONFIDENTIAL_DOCS_RESTRICTED}</p>}
      <section className="mt-8">
        <h2 className="h-sec">Uploaded by employees</h2>
        <p className="mt-1 text-[15px] text-mut">{EMPLOYEE_DOC_VISIBILITY}</p>
        {uploaded.error && <p className="mt-3 font-semibold text-bronze">{uploaded.error.message}</p>}
        <div className="mt-4 space-y-3">
          {personal.map((d) => {
            const open = personalUrl(d.storage_path);
            const exp = expiryLabel(daysLeft(d.expires_on));
            return (
              <article key={d.id} className="card">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <span><b className="text-ink">{d.name}</b> <span className="text-[13px] text-mut">{d.category} · {person(d.owner_id)} · {d.status}</span></span>
                  <span className={exp.tone}>{d.expires_on ? `${exp.text} · ${fmtDate(d.expires_on)}` : "No expiry"}</span>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-3 text-[15px]">
                  {open ? <a href={open} target="_blank" rel="noreferrer" className="file-name font-semibold text-bronze-deep underline">Open {d.file_name}</a> : <span className="text-mut">File not uploaded</span>}
                  {d.issuer && <span>Issuer: {d.issuer}</span>}
                  {d.review_note && <span className="text-mut">{d.review_note}</span>}
                </div>
                {d.status !== "Withdrawn" && (!RESTRICTED_DOC_CATEGORIES.includes(d.category as (typeof RESTRICTED_DOC_CATEGORIES)[number]) || profile.role === "admin") && (
                  <form action={reviewEmployeeDocument} className="mt-4 flex flex-wrap items-end gap-3">
                    <input type="hidden" name="id" value={d.id} />
                    <label className="label">Decision
                      <select name="status" className="input" defaultValue={d.status === "Submitted" ? "Accepted" : d.status}>
                        <option value="Accepted">Accept</option>
                        <option value="Needs replacement">Needs a new copy</option>
                        <option value="Withdrawn">Withdraw</option>
                      </select>
                    </label>
                    <label className="label min-w-[240px] flex-1">Note<input name="note" className="input" placeholder="Required if you ask for a new copy" /></label>
                    <button className="btn-ink">Save review</button>
                  </form>
                )}
              </article>
            );
          })}
          {!personal.length && !uploaded.error && <p className="text-mut">{profile.role === "admin" ? "No employee uploads yet." : "No certification or form uploads are visible. Identification, contracts, onboarding packets, and personnel records are restricted to the CEO with two-factor."}</p>}
        </div>
      </section>
      {canWrite && <details className="card mt-6" open={!docs.length}>
        <summary className="cursor-pointer font-semibold text-ink">Add a document</summary>
        <div className="mt-4"><DocForm people={list} categories={libraryCategories(docs.map((d) => d.category))} /></div>
      </details>}
      <ComplianceDocs
        docs={docs.map((d) => ({
          ...d,
          holder: person(d.holder_id),
          fileUrl: url(d.path),
          versions: versionRows.filter((v) => v.document_id === d.id),
        }))}
        people={list}
        canWrite={canWrite}
        emptyText={profile.role === "admin" ? "No documents yet. Start with your CSLB license, DIR registration, general liability and workers' comp certificates." : "No company documents are visible with this role."}
      />
    </div>
  );
}
