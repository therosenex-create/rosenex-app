"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PERSONAL_DOC_CATEGORIES, employeeDocFileName, employeeDocPath, looksLikeSsn, type PersonalDocCategory } from "@/lib/employeeDocs";

type Renewal = { id: string; name: string; status: string };

export default function EmployeeUpload({ userId, renewals }: { userId: string; renewals: Renewal[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const name = String(f.get("name") ?? "").trim();
    const category = String(f.get("category") ?? "") as PersonalDocCategory;
    const issuer = String(f.get("issuer") ?? "").trim();
    const number = String(f.get("document_number") ?? "").trim();
    const issued = String(f.get("issued_on") ?? "");
    const expires = String(f.get("expires_on") ?? "");
    const replaces = String(f.get("replaces_id") ?? "");
    const file = f.get("file") as File | null;
    if (!name) return setError("Enter the document name.");
    if (!PERSONAL_DOC_CATEGORIES.includes(category)) return setError("Choose a certification, identification, form, contract, onboarding packet, or personnel record.");
    if (looksLikeSsn(name) || (issuer && looksLikeSsn(issuer)) || (number && looksLikeSsn(number))) {
      return setError("Do not type a Social Security number. Upload a photo or PDF of the document.");
    }
    if (!file || !file.size) return setError("Choose the file.");
    if (file.size > 15 * 1048576) return setError("The file is over 15 MB.");
    setBusy(true);
    setError("");
    const supabase = createClient();
    const id = crypto.randomUUID();
    const fileName = employeeDocFileName(file.name);
    const row = {
      id, owner_id: userId, category, name,
      issuer: issuer || null, document_number: number || null,
      issued_on: issued || null, expires_on: expires || null,
      file_name: fileName, storage_path: employeeDocPath(userId, id, fileName),
      replaces_id: replaces || null, status: "Submitted",
    };
    const inserted = await supabase.from("employee_documents").insert(row).select("storage_path").single();
    if (inserted.error || !inserted.data) {
      setBusy(false);
      return setError(inserted.error?.message ?? "The document was not saved.");
    }
    const up = await supabase.storage.from("employee-docs").upload(inserted.data.storage_path, file, { contentType: file.type || undefined, upsert: false });
    setBusy(false);
    if (up.error) {
      setError(`Saved, but the file did not upload: ${up.error.message}. You can withdraw it and try again.`);
      router.refresh();
      return;
    }
    form.reset();
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="card mt-6 grid gap-3 sm:grid-cols-2">
      <h2 className="h-sec sm:col-span-2">Upload a certification, ID, form, contract, or personnel record</h2>
      <p className="text-[15px] text-mut sm:col-span-2">This is your own file. Pay statements and tax forms are published by the office from QuickBooks. Do not type a Social Security number.</p>
      <label className="label">Name<input name="name" required maxLength={200} className="input" placeholder="OSHA 30 card, driver license, W-4" /></label>
      <label className="label">Kind
        <select name="category" className="input" defaultValue="Certification">{PERSONAL_DOC_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
      </label>
      <label className="label">Issuer<input name="issuer" maxLength={200} className="input" placeholder="OSHA, DMV" /></label>
      <label className="label">Number, if it is not a Social Security number<input name="document_number" maxLength={80} className="input" /></label>
      <label className="label">Issued<input type="date" name="issued_on" className="input" /></label>
      <label className="label">Expires<input type="date" name="expires_on" className="input" /></label>
      {renewals.length > 0 && (
        <label className="label sm:col-span-2">This replaces
          <select name="replaces_id" className="input" defaultValue="">
            <option value="">Nothing — this is a new document</option>
            {renewals.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.status})</option>)}
          </select>
        </label>
      )}
      <label className="label sm:col-span-2">File (PDF or photo)<input type="file" name="file" required accept="application/pdf,image/*" className="input" /></label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button disabled={busy} className="btn-ink">{busy ? "Uploading..." : "Submit document"}</button>
        {error && <span role="alert" className="font-semibold text-bronze">{error}</span>}
      </div>
    </form>
  );
}
