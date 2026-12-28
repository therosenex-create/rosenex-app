"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { DOC_CATEGORIES, type CompanyDoc } from "@/lib/compliance";
import { safeFileName } from "@/lib/projects";

type Person = { id: string; label: string };

/** Adds or updates a compliance document, uploading the file straight to storage. */
export default function DocForm({ people, doc, categories = DOC_CATEGORIES }: { people: Person[]; doc?: CompanyDoc; categories?: string[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const s = (k: string) => String(f.get(k) ?? "").trim();
    const file = f.get("file") as File | null;
    if (!s("name")) return setError("Enter the document name.");
    if (file && file.size > 25 * 1048576) return setError("The file is over 25 MB.");
    setBusy(true); setError("");
    const supabase = createClient();
    const row = { name: s("name"), category: s("category"), holder_id: s("holder_id") || null, issuer: s("issuer") || null, number: s("number") || null,
      issued_on: s("issued_on") || null, expires_on: s("expires_on") || null, notes: s("notes") || null };
    const res = doc ? await supabase.from("company_documents").update(row).eq("id", doc.id).select("id,path,file_name,version_no").single()
                    : await supabase.from("company_documents").insert(row).select("id,path,file_name,version_no").single();
    if (res.error) { setBusy(false); return setError(res.error.message); }
    if (file && file.size) {
      const path = `${res.data.id}/${Date.now()}-${safeFileName(file.name)}`;
      const up = await supabase.storage.from("company-docs").upload(path, file, { contentType: file.type || undefined });
      if (up.error) { setBusy(false); return setError(`Saved, but the file didn't upload: ${up.error.message}`); }
      const nextVersion = (res.data.version_no ?? 1) + (doc && res.data.path ? 1 : 0);
      if (doc && res.data.path) {
        const kept = await supabase.from("company_document_versions").insert({
          document_id: res.data.id, version_no: res.data.version_no ?? 1, path: res.data.path, file_name: res.data.file_name,
          notes: "Replaced by a new file. The previous file stays in this version record.",
        });
        if (kept.error) { setBusy(false); return setError(kept.error.message); }
      }
      await supabase.from("company_documents").update({ path, file_name: file.name, version_no: doc && res.data.path ? nextVersion : (res.data.version_no ?? 1) }).eq("id", res.data.id);
    }
    setBusy(false);
    if (!doc) form.reset();
    router.refresh();
  }
  return (
    <form onSubmit={submit} className="grid min-w-0 max-w-full gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label className="label sm:col-span-2 lg:col-span-4">Document<textarea name="name" defaultValue={doc?.name} required maxLength={200} rows={2} className="input min-h-11" placeholder="e.g. General liability certificate, CSLB license, OSHA 30 card" /></label>
      <label className="label">Type<select name="category" defaultValue={doc?.category ?? "Insurance"} className="input">{categories.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="label">Belongs to<select name="holder_id" defaultValue={doc?.holder_id ?? ""} className="input"><option value="">Company</option>{people.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
      <label className="label">Issuer / carrier<input name="issuer" defaultValue={doc?.issuer ?? ""} maxLength={200} className="input" /></label>
      <label className="label">Number / policy #<input name="number" defaultValue={doc?.number ?? ""} maxLength={100} className="input" /></label>
      <label className="label">Issued<input type="date" name="issued_on" defaultValue={doc?.issued_on ?? ""} className="input" /></label>
      <label className="label">Expires<input type="date" name="expires_on" defaultValue={doc?.expires_on ?? ""} className="input" /></label>
      <label className="label sm:col-span-2 lg:col-span-4">Notes<textarea name="notes" defaultValue={doc?.notes ?? ""} maxLength={1000} rows={3} className="input min-h-[4.5rem]" /></label>
      <div className="label lg:col-span-2">
        {doc?.file_name ? "Replace file" : "File (PDF or photo)"}
        {doc?.file_name ? <p className="file-name mt-1 text-[13px] font-normal normal-case tracking-normal text-ink">{doc.file_name}</p> : null}
        <input type="file" name="file" accept=".pdf,image/*,.doc,.docx" className="input mt-1" />
      </div>
      <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-4">
        <button disabled={busy} className="btn-ink">{busy ? "Saving..." : doc ? "Save changes" : "Add document"}</button>
        {error && <span role="alert" className="font-semibold text-bronze">{error}</span>}
      </div>
    </form>
  );
}
