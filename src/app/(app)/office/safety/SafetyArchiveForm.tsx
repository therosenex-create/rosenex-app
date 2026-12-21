"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { safeFileName } from "@/lib/projects";

export default function SafetyArchiveForm({ jobs, types }: { jobs: { id: string; name: string }[]; types: string[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const file = f.get("file") as File | null;
    if (!file || !file.size) return setError("Choose the signed form.");
    if (file.size > 25 * 1048576) return setError("The file is over 25 MB.");
    setBusy(true); setError("");
    const supabase = createClient();
    const id = crypto.randomUUID();
    const fileName = safeFileName(file.name).slice(0, 120) || "signed-form.pdf";
    const path = `archive/${id}/${fileName}`;
    const inserted = await supabase.from("safety_form_archives").insert({
      id,
      project_id: String(f.get("project_id") ?? "") || null,
      form_type: String(f.get("form_type") ?? "Other"),
      form_date: String(f.get("form_date") ?? "") || null,
      description: String(f.get("description") ?? "").trim() || null,
      storage_path: path,
      file_name: fileName,
      source_system: String(f.get("source_system") ?? "").trim() || null,
      source_id: String(f.get("source_id") ?? "").trim() || null,
    });
    if (inserted.error) { setBusy(false); return setError(inserted.error.message); }
    const up = await supabase.storage.from("safety-archive").upload(path, file, { contentType: file.type || undefined, upsert: false });
    setBusy(false);
    if (up.error) return setError(`Saved, but the file did not upload: ${up.error.message}`);
    form.reset();
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="card mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <h2 className="h-sec sm:col-span-2 lg:col-span-4">Archive a historical signed form</h2>
      <p className="text-[15px] text-mut sm:col-span-2 lg:col-span-4">Use this for signed files that already exist. A new live safety form still has to be signed in the app.</p>
      <label className="label">Project<select name="project_id" className="input"><option value="">None</option>{jobs.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}</select></label>
      <label className="label">Form type<select name="form_type" className="input">{types.map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="label">Form date<input type="date" name="form_date" className="input" /></label>
      <label className="label">Source id<input name="source_id" className="input" /></label>
      <label className="label sm:col-span-2">Description<input name="description" className="input" /></label>
      <label className="label">Source system<input name="source_system" className="input" placeholder="drive" /></label>
      <label className="label">Signed file *<input type="file" name="file" required className="input" /></label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
        <button disabled={busy} className="btn-ink">{busy ? "Saving..." : "Archive form"}</button>
        {error && <span role="alert" className="font-semibold text-bronze">{error}</span>}
      </div>
    </form>
  );
}
