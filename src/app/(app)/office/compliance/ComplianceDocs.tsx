"use client";

import { useMemo, useState } from "react";
import { fmtDate } from "@/lib/format";
import { daysLeft, expiryLabel, libraryCategories, SIGNATURE_STATUSES, type CompanyDoc, type CompanyDocVersion } from "@/lib/compliance";
import { DOC_PAGE_SIZE, filterCompanyDocs, paginateDocs, sortCompanyDocs, type DocExpiryFilter, type DocHolderFilter, type DocSort } from "@/lib/complianceFilter";
import MediaStage from "@/components/MediaStage";
import DocForm from "./DocForm";
import { deleteDoc, saveDocumentSignature } from "./actions";

export type ComplianceDocRow = CompanyDoc & {
  holder: string;
  fileUrl: string | null;
  versions: CompanyDocVersion[];
};

export default function ComplianceDocs({
  docs, people, canWrite, emptyText,
}: {
  docs: ComplianceDocRow[];
  people: { id: string; label: string }[];
  canWrite: boolean;
  emptyText: string;
}) {
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [expiry, setExpiry] = useState<DocExpiryFilter>("all");
  const [holder, setHolder] = useState<DocHolderFilter>("all");
  const [missingOnly, setMissingOnly] = useState(false);
  const [sort, setSort] = useState<DocSort>("expiry");
  const [page, setPage] = useState(1);

  const filtered = useMemo(
    () => sortCompanyDocs(filterCompanyDocs(docs, { q, category, expiry, holder, missingOnly }), sort),
    [docs, q, category, expiry, holder, missingOnly, sort],
  );
  const shown = paginateDocs(filtered, page, DOC_PAGE_SIZE);
  const categories = useMemo(() => libraryCategories(docs.map((d) => d.category)), [docs]);

  function resetPage() { setPage(1); }

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="h-sec">Company and crew documents</h2>
          <p className="mt-1 text-[14px] text-mut">{docs.length} on file. Search or filter before opening a record.</p>
        </div>
      </div>
      <div className="card mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="label lg:col-span-2">Search
          <input value={q} onChange={(e) => { setQ(e.target.value); resetPage(); }} className="input" placeholder="Name, person, number, file" />
        </label>
        <label className="label">Category
          <select value={category} onChange={(e) => { setCategory(e.target.value); resetPage(); }} className="input">
            <option value="">All categories</option>
            {categories.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="label">Expiry
          <select value={expiry} onChange={(e) => { setExpiry(e.target.value as DocExpiryFilter); resetPage(); }} className="input">
            <option value="all">Any expiry</option>
            <option value="expired">Expired</option>
            <option value="soon">Expiring in 30 days</option>
            <option value="current">Current</option>
            <option value="none">No expiry</option>
          </select>
        </label>
        <label className="label">Holder
          <select value={holder} onChange={(e) => { setHolder(e.target.value as DocHolderFilter); resetPage(); }} className="input">
            <option value="all">Company and crew</option>
            <option value="company">Company</option>
            <option value="crew">Crew</option>
          </select>
        </label>
        <label className="label">Sort
          <select value={sort} onChange={(e) => { setSort(e.target.value as DocSort); resetPage(); }} className="input">
            <option value="expiry">Expiry, soonest first</option>
            <option value="name">Name</option>
            <option value="category">Category</option>
            <option value="holder">Holder</option>
          </select>
        </label>
        <label className="flex min-h-11 items-center gap-2 text-[14px] text-ink lg:col-span-5">
          <input type="checkbox" checked={missingOnly} onChange={(e) => { setMissingOnly(e.target.checked); resetPage(); }} className="h-4 w-4" />
          Missing a file only
        </label>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={`pill ${category === "" ? "bg-[#F4EDE3] text-bronze-deep" : "bg-panel text-mut"}`} onClick={() => { setCategory(""); resetPage(); }}>All categories</button>
        {categories.map((c) => (
          <button key={c} type="button" className={`pill ${category === c ? "bg-[#F4EDE3] text-bronze-deep" : "bg-panel text-mut"}`} onClick={() => { setCategory(c); resetPage(); }}>{c}</button>
        ))}
      </div>
      <p className="mt-3 text-[13px] text-mut">
        {shown.total ? `Showing ${shown.from}–${shown.to} of ${shown.total}` : "No documents match these filters."}
        {filtered.length !== docs.length ? ` · filtered from ${docs.length}` : ""}
      </p>
      <div className="mt-4 space-y-3">
        {shown.rows.map((d) => {
          const e = expiryLabel(daysLeft(d.expires_on));
          return (
            <details key={d.id} className="card min-w-0 max-w-full overflow-hidden">
              <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-3">
                <span className="min-w-0">
                  <b className="text-ink">{d.name}</b>
                  <span className="mt-1 block text-[13px] text-mut">{d.category} · {d.holder}{d.number ? ` · #${d.number}` : ""} · v{d.version_no ?? 1} · {d.signature_status ?? "Not required"}</span>
                </span>
                <span className={e.tone}>{e.text}{d.expires_on ? ` · ${fmtDate(d.expires_on)}` : ""}</span>
              </summary>
              <div className="mt-4 flex flex-wrap gap-3 text-[15px]">
                {d.fileUrl ? <a href={d.fileUrl} target="_blank" rel="noreferrer" className="file-name font-semibold text-bronze-deep underline">Open {d.file_name}</a> : <span className="text-mut">No file attached</span>}
                {d.fileUrl && d.file_name ? <div className="basis-full"><MediaStage items={[{ id: d.id, name: d.file_name, url: d.fileUrl }]} empty="" /></div> : null}
                {d.issuer && <span>Issuer: {d.issuer}</span>}
                {d.issued_on && <span>Issued {fmtDate(d.issued_on)}</span>}
                {d.signed_on && <span>Signed {fmtDate(d.signed_on)}{d.signed_by ? ` by ${d.signed_by}` : ""}</span>}
              </div>
              {d.versions.length > 0 && (
                <ul className="mt-3 divide-y divide-line text-[13px]">
                  {d.versions.map((v) => (
                    <li key={v.id} className="file-name py-2">Version {v.version_no} · {v.file_name ?? "No file name"} · {fmtDate(v.created_at)}{v.notes ? ` · ${v.notes}` : ""}</li>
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
              {canWrite && <div className="mt-4"><DocForm people={people} doc={d} categories={categories} /></div>}
              {canWrite && <form action={deleteDoc} className="mt-3 flex items-center gap-2"><input type="hidden" name="id" value={d.id} /><label className="text-[13px]"><input type="checkbox" required className="mr-1" />Confirm</label><button className="btn min-h-9">Delete document</button></form>}
            </details>
          );
        })}
        {!docs.length && <p className="text-mut">{emptyText}</p>}
      </div>
      {shown.pages > 1 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" className="btn" disabled={shown.page <= 1} onClick={() => setPage(shown.page - 1)}>Previous</button>
          <span className="text-[13px] text-mut">Page {shown.page} of {shown.pages}</span>
          <button type="button" className="btn" disabled={shown.page >= shown.pages} onClick={() => setPage(shown.page + 1)}>Next</button>
        </div>
      )}
    </section>
  );
}
