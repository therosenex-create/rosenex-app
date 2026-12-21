"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { payDocTypes, retainUntil, sha256Hex } from "@/lib/payrollPublish";

type Person = { id: string; label: string; worker_class: string };

export default function PayrollDesk({ people }: { people: Person[] }) {
  const router = useRouter();
  const [personId, setPersonId] = useState(people[0]?.id ?? "");
  const person = useMemo(() => people.find((p) => p.id === personId) ?? people[0], [people, personId]);
  const types = payDocTypes(person?.worker_class ?? "w2");
  const [docType, setDocType] = useState<string>(types[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const type = types.some((t) => t === docType) ? docType : types[0];

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!person) return setError("Add the person to the directory first.");
    const form = e.currentTarget;
    const f = new FormData(form);
    const file = f.get("file") as File | null;
    const payDate = String(f.get("pay_date") ?? "");
    const periodStart = String(f.get("pay_period_start") ?? "");
    const periodEnd = String(f.get("pay_period_end") ?? "");
    const taxYear = Number(f.get("tax_year") ?? "");
    if (!file || file.type !== "application/pdf") return setError("Choose the QuickBooks PDF.");
    if (file.size > 15 * 1048576) return setError("The file is over 15 MB.");
    setBusy(true);
    setError("");
    const supabase = createClient();
    // Check for the same file first, so a duplicate never leaves an empty batch behind.
    const bytes = await file.arrayBuffer();
    const fileHash = await sha256Hex(bytes);
    const dup = await supabase.from("payroll_documents").select("id").eq("file_sha256", fileHash).neq("status", "Withdrawn").limit(1);
    if (dup.error) { setBusy(false); return setError(dup.error.message); }
    if (dup.data?.length) { setBusy(false); return setError("This exact PDF is already on file. Withdraw the old one first if it was wrong."); }
    const batch = await supabase.from("payroll_import_batches").insert({
      doc_type: type,
      source: "QuickBooks PDF",
      status: "Review",
      pay_date: type === "Pay stub" ? payDate : null,
      pay_period_start: type === "Pay stub" ? periodStart : null,
      pay_period_end: type === "Pay stub" ? periodEnd : null,
      tax_year: type === "Pay stub" ? null : taxYear,
    }).select("id").single();
    if (batch.error || !batch.data) { setBusy(false); return setError(batch.error?.message ?? "The batch was not created."); }
    const docId = crypto.randomUUID();
    const path = `${batch.data.id}/${docId}.pdf`;
    let keep: string;
    try { keep = retainUntil(type, payDate || null, type === "Pay stub" ? null : taxYear); }
    catch (err) { setBusy(false); return setError((err as Error).message); }
    const row = await supabase.from("payroll_documents").insert({
      id: docId, batch_id: batch.data.id, employee_id: person.id, doc_type: type,
      pay_date: type === "Pay stub" ? payDate : null,
      pay_period_start: type === "Pay stub" ? periodStart : null,
      pay_period_end: type === "Pay stub" ? periodEnd : null,
      tax_year: type === "Pay stub" ? null : taxYear,
      storage_path: path, file_sha256: fileHash, original_filename: file.name,
      match_status: "Manual", match_method: "Manual", status: "Pending", retain_until: keep,
    });
    if (row.error) { setBusy(false); return setError(row.error.message); }
    const up = await supabase.storage.from("payroll-docs").upload(path, file, { contentType: "application/pdf", upsert: false });
    setBusy(false);
    if (up.error) return setError(`The record was saved, but the PDF did not upload: ${up.error.message}`);
    form.reset();
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="card mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <h2 className="h-sec sm:col-span-2 lg:col-span-4">Add a QuickBooks PDF</h2>
      <p className="text-[15px] text-mut sm:col-span-2 lg:col-span-4">Upload the file QuickBooks already produced. This screen does not calculate pay, and it does not store wage amounts. Finance approves the batch, then an administrator publishes it. Both steps need this two-factor session.</p>
      <label className="label lg:col-span-2">Person
        <select name="person" className="input" value={person?.id ?? ""} onChange={(ev) => { setPersonId(ev.target.value); setDocType(payDocTypes(people.find((p) => p.id === ev.target.value)?.worker_class ?? "w2")[0]); }}>
          {people.map((p) => <option key={p.id} value={p.id}>{p.label} · {p.worker_class === "contractor" ? "1099" : "W-2"}</option>)}
        </select>
      </label>
      <label className="label">File type
        <select name="doc_type" className="input" value={type} onChange={(ev) => setDocType(ev.target.value)}>{types.map((t) => <option key={t}>{t}</option>)}</select>
      </label>
      <label className="label">PDF<input type="file" name="file" accept="application/pdf" required className="input" /></label>
      {type === "Pay stub" ? (
        <>
          <label className="label">Period start<input type="date" name="pay_period_start" required className="input" /></label>
          <label className="label">Period end<input type="date" name="pay_period_end" required className="input" /></label>
          <label className="label">Pay date<input type="date" name="pay_date" required className="input" /></label>
        </>
      ) : (
        <label className="label">Tax year<input name="tax_year" type="number" min={2020} max={2100} required defaultValue={new Date().getFullYear() - 1} className="input" /></label>
      )}
      <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-4">
        <button className="btn-ink" disabled={busy || !people.length}>{busy ? "Saving..." : "Add to a review batch"}</button>
        {error && <span role="alert" className="font-semibold text-bronze">{error}</span>}
      </div>
    </form>
  );
}
