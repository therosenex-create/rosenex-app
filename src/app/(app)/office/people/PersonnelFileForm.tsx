"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { OFFICE_PERSONNEL_CATEGORIES, employeeDocFileName, looksLikeSsn } from "@/lib/employeeDocs";

export default function PersonnelFileForm({ ownerId }: { ownerId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const name = String(f.get("name") ?? "").trim();
    const category = String(f.get("category") ?? "");
    const file = f.get("file") as File | null;
    if (!name) return setError("Enter the document name.");
    if (!OFFICE_PERSONNEL_CATEGORIES.includes(category as (typeof OFFICE_PERSONNEL_CATEGORIES)[number])) {
      return setError("Choose a contract, onboarding packet, or personnel record.");
    }
    if (looksLikeSsn(name)) return setError("Do not type a Social Security number. Upload a photo or PDF of the document.");
    if (!file || !file.size) return setError("Choose the file.");
    if (file.size > 15 * 1048576) return setError("The file is over 15 MB.");
    setBusy(true); setError("");
    const supabase = createClient();
    const filed = await supabase.rpc("office_file_employee_document", {
      p_owner: ownerId, p_category: category, p_name: name, p_file_name: employeeDocFileName(file.name),
      p_issuer: String(f.get("issuer") ?? "").trim() || null,
      p_document_number: String(f.get("document_number") ?? "").trim() || null,
      p_issued_on: String(f.get("issued_on") ?? "") || null,
      p_expires_on: String(f.get("expires_on") ?? "") || null,
    });
    if (filed.error || !filed.data) { setBusy(false); return setError(filed.error?.message ?? "The document was not saved."); }
    const path = (filed.data as { storage_path: string }).storage_path;
    const up = await supabase.storage.from("employee-docs").upload(path, file, { contentType: file.type || undefined, upsert: false });
    setBusy(false);
    if (up.error) return setError(`Saved, but the file did not upload: ${up.error.message}`);
    form.reset();
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="card mt-6 grid gap-3 sm:grid-cols-2">
      <h2 className="h-sec sm:col-span-2">File a contract, onboarding packet, or personnel record</h2>
      <p className="text-[15px] text-mut sm:col-span-2">These files stay with the person, including after employment ends. Only the CEO with two-factor can open another person&apos;s copy. Do not type a Social Security number.</p>
      <label className="label">Name *<input name="name" required maxLength={200} className="input" /></label>
      <label className="label">Kind
        <select name="category" className="input" defaultValue="Employment Agreement / Contract">{OFFICE_PERSONNEL_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
      </label>
      <label className="label">Issuer<input name="issuer" maxLength={200} className="input" /></label>
      <label className="label">Number, if it is not a Social Security number<input name="document_number" maxLength={80} className="input" /></label>
      <label className="label">Issued<input type="date" name="issued_on" className="input" /></label>
      <label className="label">Expires<input type="date" name="expires_on" className="input" /></label>
      <label className="label sm:col-span-2">File (PDF or photo)<input type="file" name="file" required accept="application/pdf,image/*" className="input" /></label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button disabled={busy} className="btn-ink">{busy ? "Filing..." : "File document"}</button>
        {error && <span role="alert" className="font-semibold text-bronze">{error}</span>}
      </div>
    </form>
  );
}
