import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole, STAFF, isOffice } from "@/lib/auth";
import { reviewReport } from "@/app/(app)/office/actions";
import Flash from "@/components/Flash";
import { fmtDate, fmtDateTime } from "@/lib/format";
import type { DailyReport, ProjectFile } from "@/lib/projects";
import { loadDirectory } from "@/lib/directory";
import MediaStage from "@/components/MediaStage";

export default async function Report({ params, searchParams }: PageProps<"/projects/[id]/reports/[rid]">) {
  const { id, rid } = await params;
  const sp = await searchParams;
  const { supabase, profile } = await requireRole(STAFF);
  const [{ data: card }, { data }, { data: files }] = await Promise.all([
    supabase.rpc("crew_job_card", { pid: id }),
    supabase.from("daily_reports").select("*").eq("id", rid).eq("project_id", id).maybeSingle(),
    supabase.from("project_files").select("*").eq("daily_report_id", rid),
  ]);
  const p = ((Array.isArray(card) ? card[0] : card) ?? (await supabase.from("jobs").select("id,name").eq("id", id).maybeSingle()).data) as { id: string; name: string } | null;
  if (!p || !data) notFound();
  const r = data as DailyReport;
  const directory = await loadDirectory(supabase);
  const author = directory.find((p) => p.id === r.author_id) ?? null;
  const list = (files ?? []) as ProjectFile[];
  const signed = list.length ? (await supabase.storage.from("project-files").createSignedUrls(list.map((f) => f.path), 3600)).data ?? [] : [];
  const row = (label: string, v: string | number | null) => v != null && v !== "" && <div><div className="label">{label}</div><p className="whitespace-pre-wrap">{v}</p></div>;
  return (
    <div className="max-w-4xl">
      <Link href={`/projects/${p.id}?tab=reports`} className="text-sm font-semibold text-bronze-deep">← {p.name}</Link>
      <h1 className="h-page mt-2">Daily report, {fmtDate(r.report_date)}</h1>
      <p className="text-mut">By {author?.full_name || author?.email || "—"} · submitted {fmtDateTime(r.created_at)}</p>
      <Flash sp={sp} />
      {typeof sp.upload_error === "string" && <p className="mt-3 font-semibold text-bronze">Report saved, but some photos didn&apos;t upload: {sp.upload_error}</p>}
      {isOffice(profile.role) && profile.id !== r.author_id && (
        <form action={reviewReport} className="card mt-4 flex flex-wrap items-end gap-3">
          <input type="hidden" name="id" value={r.id} /><input type="hidden" name="project_id" value={p.id} />
          <label className="label">Note<input name="note" className="input" placeholder="Required if you send it back" /></label>
          <button name="status" value="Reviewed" className="btn-ink">Mark reviewed</button>
          <button name="status" value="Returned" className="btn">Send back</button>
        </form>
      )}
      <section className="card mt-6 grid gap-4 sm:grid-cols-3">
        {row("Weather", r.weather)}{row("Crew on site", r.crew_count)}{row("Crew hours", r.crew_hours)}
        <div className="sm:col-span-3">{row("Work performed", r.work_performed)}</div>
        {row("Equipment", r.equipment)}{row("Materials", r.materials)}{row("Delays / issues", r.delays)}
        {row("Safety", r.safety)}{row("Visitors / inspections", r.visitors)}
      </section>
      <section className="mt-6">
        <h2 className="h-sec">Photos and video</h2>
        <div className="mt-3">
          <MediaStage
            items={list.map((f) => ({ id: f.id, name: f.name, url: signed.find((x) => x.path === f.path)?.signedUrl ?? null }))}
            empty="No photos or videos are attached to this report."
          />
        </div>
        {list.filter((f) => !/\.(avif|gif|jpe?g|png|webp|bmp|heic|mp4|webm|ogg|mov|m4v|mp3|wav|m4a|aac|oga)$/i.test(f.name)).map((f) => {
          const u = signed.find((x) => x.path === f.path)?.signedUrl;
          return u ? <a key={f.id} href={u} target="_blank" rel="noreferrer" className="mt-2 block text-sm font-semibold text-bronze-deep underline">{f.name}</a> : <p key={f.id} className="mt-2 text-sm text-mut">{f.name}</p>;
        })}
      </section>
    </div>
  );
}
