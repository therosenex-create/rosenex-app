"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { FILE_CATEGORIES, safeFileName } from "@/lib/projects";

const MAX_MB = 50;

/** Uploads files into a project's folder and records them. Returns ids through onDone. */
export async function uploadProjectFiles(opts: {
  projectId: string; userId: string; files: File[]; category: string; dailyReportId?: string | null; taskId?: string | null;
  onProgress?: (msg: string) => void;
}) {
  const supabase = createClient();
  const errors: string[] = [];
  for (const [i, file] of opts.files.entries()) {
    if (file.size > MAX_MB * 1048576) { errors.push(`${file.name} is over ${MAX_MB} MB`); continue; }
    opts.onProgress?.(`Uploading ${i + 1} of ${opts.files.length}: ${file.name}`);
    const path = `${opts.projectId}/${opts.category.toLowerCase().replace(/\s+/g, "-")}/${Date.now()}-${safeFileName(file.name)}`;
    const up = await supabase.storage.from("project-files").upload(path, file, { contentType: file.type || undefined });
    if (up.error) { errors.push(`${file.name}: ${up.error.message}`); continue; }
    const rec = await supabase.from("project_files").insert({
      project_id: opts.projectId, path, name: file.name, size: file.size, category: opts.category, uploaded_by: opts.userId,
      daily_report_id: opts.dailyReportId ?? null, task_id: opts.taskId ?? null,
    });
    if (rec.error) { errors.push(`${file.name}: ${rec.error.message}`); await supabase.storage.from("project-files").remove([path]); }
  }
  return errors;
}

export default function FileUploader({ projectId, userId }: { projectId: string; userId: string }) {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [category, setCategory] = useState("Plans");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!files.length) return;
    setError("");
    const errs = await uploadProjectFiles({ projectId, userId, files, category, onProgress: setBusy });
    setBusy("");
    setFiles([]);
    (e.target as HTMLFormElement).reset();
    if (errs.length) setError(errs.join(" · "));
    router.refresh();
  }
  return (
    <form onSubmit={submit} className="grid items-end gap-3 sm:grid-cols-[1fr_180px_auto]">
      <label className="label">Files (up to {MAX_MB} MB each)<input type="file" multiple onChange={(e) => setFiles(Array.from(e.target.files ?? []))} className="input" /></label>
      <label className="label">Category<select value={category} onChange={(e) => setCategory(e.target.value)} className="input">{FILE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
      <button className="btn-ink" disabled={!files.length || !!busy}>{busy ? "Uploading…" : "Upload"}</button>
      {busy && <p className="text-sm text-mut sm:col-span-3">{busy}</p>}
      {error && <p className="text-sm font-semibold text-bronze sm:col-span-3">{error}</p>}
    </form>
  );
}
