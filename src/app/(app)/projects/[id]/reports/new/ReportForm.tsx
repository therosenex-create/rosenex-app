"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createDailyReport, type ReportState } from "../../../actions";
import { uploadProjectFiles } from "@/components/FileUploader";

export default function ReportForm({ projectId, userId, today }: { projectId: string; userId: string; today: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<ReportState, FormData>(createDailyReport, {});
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState("");
  const done = useRef<string | null>(null);
  useEffect(() => {
    if (!state.id || done.current === state.id) return;
    done.current = state.id;
    (async () => {
      let errs: string[] = [];
      if (photos.length) errs = await uploadProjectFiles({ projectId, userId, files: photos, category: "Photo", dailyReportId: state.id, onProgress: setBusy });
      router.push(`/projects/${projectId}/reports/${state.id}${errs.length ? `?upload_error=${encodeURIComponent(errs.join(" · ").slice(0, 300))}` : ""}`);
    })();
  }, [state.id, photos, projectId, userId, router]);
  return (
    <form action={action} className="card grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="project_id" value={projectId} />
      <label className="label">Date<input type="date" name="report_date" defaultValue={today} max={today} className="input" /></label>
      <label className="label">Weather<input name="weather" className="input" placeholder="Clear, 68°F" /></label>
      <label className="label">Crew on site<input name="crew_count" inputMode="numeric" className="input" placeholder="6" /></label>
      <label className="label">Total crew hours<input name="crew_hours" inputMode="decimal" className="input" placeholder="48" /></label>
      <label className="label sm:col-span-2">Work performed *<textarea name="work_performed" required rows={5} className="input" placeholder="Crack sealed north lot, 2,400 LF. Started slurry on rows A to D." /></label>
      <label className="label">Equipment on site<textarea name="equipment" rows={2} className="input" placeholder="Crack seal melter, skid steer, slurry truck" /></label>
      <label className="label">Materials delivered / used<textarea name="materials" rows={2} className="input" placeholder="Slurry Type II, 14 tons" /></label>
      <label className="label">Delays / issues<textarea name="delays" rows={2} className="input" placeholder="Waited 1 h for school to clear the lot" /></label>
      <label className="label">Safety / incidents<textarea name="safety" rows={2} className="input" placeholder="Tailgate meeting held, no incidents" /></label>
      <label className="label sm:col-span-2">Visitors / inspections<input name="visitors" className="input" placeholder="District inspector, 10:30 AM" /></label>
      <label className="label sm:col-span-2">Photos<input type="file" accept="image/*" multiple onChange={(e) => setPhotos(Array.from(e.target.files ?? []))} className="input" /></label>
      {state.error && <p className="text-sm font-semibold text-bronze sm:col-span-2">{state.error}</p>}
      {busy && <p className="text-sm text-mut sm:col-span-2">{busy}</p>}
      <div className="sm:col-span-2"><button className="btn-bronze" disabled={pending || !!busy}>{pending ? "Saving…" : busy ? "Uploading photos…" : "Submit daily report"}</button></div>
    </form>
  );
}
