"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { safeFileName } from "@/lib/projects";

/** Uploads a private file and writes the path back onto an existing row. */
export default function OfficeFileAttach({
  bucket, table, id, pathPrefix,
}: { bucket: string; table: string; id: string; pathPrefix: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const file = (new FormData(e.currentTarget).get("file") as File | null);
    if (!file || !file.size) return setError("Choose the file.");
    if (file.size > 25 * 1048576) return setError("The file is over 25 MB.");
    setBusy(true); setError("");
    const supabase = createClient();
    const path = `${pathPrefix}/${Date.now()}-${safeFileName(file.name)}`;
    const up = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type || undefined, upsert: false });
    if (up.error) { setBusy(false); return setError(up.error.message); }
    const saved = await supabase.from(table).update({ storage_path: path, file_name: file.name.slice(0, 120) }).eq("id", id);
    setBusy(false);
    if (saved.error) return setError(saved.error.message);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="mt-2 flex flex-wrap items-end gap-2">
      <label className="label">Attach file<input type="file" name="file" required className="input" /></label>
      <button disabled={busy} className="btn min-h-9">{busy ? "Uploading..." : "Upload"}</button>
      {error && <span role="alert" className="text-sm font-semibold text-bronze">{error}</span>}
    </form>
  );
}
