"use client";
import { useMemo, useState, useTransition } from "react";
import { requestCorrection } from "../actions";
import { isoToPacificInput } from "@/lib/time";

const KINDS = ["Missing punch", "Wrong time", "Wrong project", "Missed break"] as const;
type Punch = { id: string; clock_in: string; clock_out: string | null; job_id: string | null; job_name: string | null };

function punchLabel(p: Punch) {
  const inn = isoToPacificInput(p.clock_in).replace("T", " ");
  const out = p.clock_out ? isoToPacificInput(p.clock_out).slice(11) : "open";
  return `${inn} – ${out} · ${p.job_name ?? "No job"}`;
}

export default function CorrectionForm({ jobs, punches }: { jobs: { id: string; name: string }[]; punches: Punch[] }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [kind, setKind] = useState<(typeof KINDS)[number]>("Missing punch");
  const [punchId, setPunchId] = useState("");
  const selected = useMemo(() => punches.find((p) => p.id === punchId) ?? null, [punchId, punches]);
  const needsPunch = kind !== "Missing punch";
  const dayDefault = selected ? isoToPacificInput(selected.clock_in).slice(0, 10) : "";
  const startDefault = selected ? isoToPacificInput(selected.clock_in).slice(11) : "";
  const endDefault = selected?.clock_out ? isoToPacificInput(selected.clock_out).slice(11) : "";

  if (done) return <p className="card mt-5">Request sent. Your supervisor approves or declines it. The original punch is kept either way.</p>;

  return (
    <form className="card mt-5 grid gap-3" onSubmit={(e) => {
      e.preventDefault();
      setError("");
      const form = new FormData(e.currentTarget);
      start(async () => {
        try { await requestCorrection(form); setDone(true); }
        catch (err) { setError(err instanceof Error ? err.message : "Could not send the request."); }
      });
    }}>
      <label className="label">What happened
        <select name="kind" className="input" value={kind} onChange={(e) => { setKind(e.target.value as (typeof KINDS)[number]); if (e.target.value === "Missing punch") setPunchId(""); }}>
          {KINDS.map((k) => <option key={k}>{k}</option>)}
        </select>
      </label>
      <label className="label">{needsPunch ? "Punch to correct" : "Original punch (optional)"}
        <select name="time_entry_id" className="input" required={needsPunch} value={punchId} onChange={(e) => setPunchId(e.target.value)}>
          <option value="">{needsPunch ? "Choose the punch" : "No original punch"}</option>
          {punches.map((p) => <option key={p.id} value={p.id}>{punchLabel(p)}</option>)}
        </select>
      </label>
      <label className="label">Date<input key={`day-${punchId}`} type="date" name="day" className="input" required defaultValue={dayDefault} /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="label">Start (Pacific)<input key={`start-${punchId}`} type="time" name="start" className="input" defaultValue={startDefault} /></label>
        <label className="label">End (Pacific)<input key={`end-${punchId}`} type="time" name="end" className="input" defaultValue={endDefault} /></label>
      </div>
      <label className="label">Project
        <select key={`job-${punchId}`} name="job_id" className="input" defaultValue={selected?.job_id ?? ""}>
          <option value="">Keep original project / not sure</option>
          {jobs.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
        </select>
      </label>
      {kind === "Missed break" && (
        <label className="label">Break minutes that should have been recorded
          <input name="break_minutes" inputMode="numeric" required min={0} className="input" placeholder="30" />
        </label>
      )}
      <label className="label">What was wrong<textarea name="reason" required minLength={3} maxLength={2000} className="input min-h-24" /></label>
      {error && <p className="font-semibold text-bronze">{error}</p>}
      <button className="btn-ink" disabled={pending}>{pending ? "Sending…" : "Send to supervisor"}</button>
    </form>
  );
}
