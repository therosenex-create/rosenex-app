"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PROJECT_TYPES } from "@/lib/company";

const MAX_MB = 50;

export default function RequestForm({ userId }: { userId: string }) {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? "").trim() || null;
    const plans = get("plans_url");
    if (plans && !/^https:\/\//.test(plans)) return setError("Plans link must start with https://");
    const big = files.find((x) => x.size > MAX_MB * 1024 * 1024);
    if (big) return setError(`${big.name} is over ${MAX_MB} MB. Share it with a link instead.`);
    const supabase = createClient();
    setBusy("Sending request…");
    const { data, error } = await supabase.from("bid_requests").insert({
      customer_id: userId, project_name: get("project_name"), agency: get("agency"), location: get("location"),
      project_type: get("project_type"), bid_due: get("bid_due"), description: get("description"), plans_url: plans,
      bond_required: f.get("bond_required") === "on", prevailing_wage: f.get("prevailing_wage") === "on",
    }).select("id").single();
    if (error || !data) { setBusy(""); return setError(error?.message ?? "Couldn't send the request."); }
    for (const [i, file] of files.entries()) {
      setBusy(`Uploading ${i + 1} of ${files.length}: ${file.name}`);
      const safe = file.name.replace(/[^\w.\-]+/g, "_");
      const { error: upErr } = await supabase.storage.from("plans").upload(`${userId}/${data.id}/${safe}`, file, { upsert: true });
      if (upErr) setError(`Request sent, but ${file.name} didn't upload: ${upErr.message}`);
    }
    router.push(`/portal/requests/${data.id}?sent=1`);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="card grid gap-4 sm:grid-cols-2">
      <label className="label sm:col-span-2">Project name *<input name="project_name" required className="input" placeholder="e.g. Elementary school sidewalk & curb replacement" /></label>
      <label className="label">Agency / owner<input name="agency" className="input" placeholder="District, city, county or owner" /></label>
      <label className="label">Location<input name="location" className="input" placeholder="Site address or city" /></label>
      <label className="label">Project type
        <select name="project_type" className="input" defaultValue=""><option value="">Select…</option>{PROJECT_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
      </label>
      <label className="label">Bid / quote due date<input name="bid_due" type="date" className="input" /></label>
      <label className="label sm:col-span-2">Scope and details<textarea name="description" rows={5} className="input" placeholder="Scope, quantities, PlanetBids or bid number, site walk date, schedule constraints" /></label>
      <label className="label sm:col-span-2">Link to plans / bid documents (PlanetBids, Dropbox, Google Drive)<input name="plans_url" type="url" className="input" placeholder="https://" /></label>
      <label className="label sm:col-span-2">Attach plans, specs, addenda (PDF, images, up to {MAX_MB} MB each)
        <input type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.dwg,.xlsx,.xls,.docx,.doc,.zip" className="input py-2" onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
      </label>
      {files.length > 0 && <ul className="text-sm text-mut sm:col-span-2">{files.map((x) => <li key={x.name}>{x.name} · {(x.size / 1048576).toFixed(1)} MB</li>)}</ul>}
      <label className="flex items-center gap-2"><input type="checkbox" name="bond_required" className="h-5 w-5" /> Bid / performance bond required</label>
      <label className="flex items-center gap-2"><input type="checkbox" name="prevailing_wage" className="h-5 w-5" /> Prevailing wage project</label>
      {error && <p className="text-sm font-semibold text-bronze sm:col-span-2">{error}</p>}
      <div className="flex items-center gap-4 sm:col-span-2">
        <button className="btn-bronze" disabled={!!busy}>{busy ? "Working…" : "Submit bid request"}</button>
        {busy && <span className="text-sm text-mut">{busy}</span>}
      </div>
    </form>
  );
}
