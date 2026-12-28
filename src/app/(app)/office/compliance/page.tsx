import { OFFICE, requireRole, isAssignableStaff } from "@/lib/auth";
import { CONFIDENTIAL_DOCS_RESTRICTED, EMPLOYEE_DOC_VISIBILITY } from "@/lib/crewAccess";
import { fmtDate } from "@/lib/format";
import { daysLeft, expiryLabel, type CompanyDoc } from "@/lib/compliance";
import Flash from "@/components/Flash";
import { Kpi, KpiRow } from "@/components/ui";
import DocForm from "./DocForm";
import { deleteDoc, reviewEmployeeDocument, runReminders, saveDocumentSignature } from "./actions";
import { SIGNATURE_STATUSES, type CompanyDocVersion } from "@/lib/compliance";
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
        <div><h1 className="h-page">Compliance</h1><p className="text-mut">Licenses, insurance, bonds, DIR registration and crew certifications. Reminders go out 60, 30 and 7 days before expiry.</p></div>
        <form action={runReminders}><button className="btn">Send due reminders now</button></form>
      </div>
      <Flash sp={sp} />
      {profile.role === "admin" ? (
      <KpiRow>
        <Kpi label="Documents" value={String(docs.length)} />
        <Kpi label="Expired" value={String(expired)} tone={expired ? "bronze" : undefined} />
        <Kpi label="Expiring in 30 days" value={String(soon)} tone={soon ? "bronze" : undefined} />
        <Kpi label="Crew certifications" value={String(docs.filter((d) => d.holder_id).length)} />
        <Kpi label="Company documents" value={String(docs.filter((d) => !d.holder_id).length)} />
        <Kpi label="Missing a file" value={String(docs.filter((d) => !d.path).length)} />
      </KpiRow>
      ) : <p className="mt-4 text-[15px] text-mut">{CONFIDENTIAL_DOCS_RESTRICTED}</p>}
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
                  {open ? <a href={open} target="_blank" rel="noreferrer" className="font-semibold text-bronze-deep underline">Open {d.file_name}</a> : <span className="text-mut">File not uploaded</span>}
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
        <div className="mt-4"><DocForm people={list} /></div>
      </details>}
      <div className="mt-6 space-y-3">{docs.map((d, i) => { const e = expiryLabel(left[i]); return (
        <details key={d.id} className="card">
          <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-3">
            <span><b className="text-ink">{d.name}</b> <span className="text-[13px] text-mut">{d.category} · {person(d.holder_id)}{d.number ? ` · #${d.number}` : ""} · v{(d as CompanyDoc & { version_no?: number }).version_no ?? 1} · {(d as CompanyDoc & { signature_status?: string }).signature_status ?? "Not required"}</span></span>
            <span className={e.tone}>{e.text}{d.expires_on ? ` · ${fmtDate(d.expires_on)}` : ""}</span>
          </summary>
          <div className="mt-4 flex flex-wrap gap-3 text-[15px]">
            {url(d.path) ? <a href={url(d.path)!} target="_blank" rel="noreferrer" className="font-semibold text-bronze-deep underline">Open {d.file_name}</a> : <span className="text-mut">No file attached</span>}
            {d.issuer && <span>Issuer: {d.issuer}</span>}{d.issued_on && <span>Issued {fmtDate(d.issued_on)}</span>}
            {d.signed_on && <span>Signed {fmtDate(d.signed_on)}{d.signed_by ? ` by ${d.signed_by}` : ""}</span>}
          </div>
          {versionRows.some((v) => v.document_id === d.id) && (
            <ul className="mt-3 divide-y divide-line text-[13px]">
              {versionRows.filter((v) => v.document_id === d.id).map((v) => (
                <li key={v.id} className="py-2">Version {v.version_no} · {v.file_name ?? "No file name"} · {fmtDate(v.created_at)}{v.notes ? ` · ${v.notes}` : ""}</li>
              ))}
            </ul>
          )}
          {canWrite && (
            <form action={saveDocumentSignature} className="mt-4 grid gap-3 sm:grid-cols-3">
              <input type="hidden" name="id" value={d.id} />
              <label className="label">Signature<select name="signature_status" defaultValue={d.signature_status ?? "Not required"} className="input">{SIGNATURE_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
              <label className="label">Signed on<input type="date" name="signed_on" defaultValue={d.signed_on ?? ""} className="input" /></label>
              <label className="label">Signed by<input name="signed_by" defaultValue={d.signed_by ?? ""} className="input" /></label>
              <div><button className="btn">Save signature status</button></div>
            </form>
          )}
          {canWrite && <div className="mt-4"><DocForm people={list} doc={d} /></div>}
          {canWrite && <form action={deleteDoc} className="mt-3 flex items-center gap-2"><input type="hidden" name="id" value={d.id} /><label className="text-[13px]"><input type="checkbox" required className="mr-1" />Confirm</label><button className="btn min-h-9">Delete document</button></form>}
        </details>); })}
        {!docs.length && <p className="text-mut">{profile.role === "admin" ? "No documents yet. Start with your CSLB license, DIR registration, general liability and workers' comp certificates." : "No company documents are visible with this role."}</p>}
      </div>
    </div>
  );
}
