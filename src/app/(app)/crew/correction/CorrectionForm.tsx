"use client";
import { useState, useTransition } from "react";
import { requestCorrection } from "../actions";

const KINDS = ["Missing punch", "Wrong time", "Wrong project", "Missed break"] as const;

export default function CorrectionForm({ jobs }: { jobs: { id: string; name: string }[] }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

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
        <select name="kind" className="input" defaultValue="Missing punch">{KINDS.map((k) => <option key={k}>{k}</option>)}</select>
      </label>
      <label className="label">Date<input type="date" name="day" className="input" required /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="label">Start (Pacific)<input type="time" name="start" className="input" /></label>
        <label className="label">End (Pacific)<input type="time" name="end" className="input" /></label>
      </div>
      <label className="label">Project
        <select name="job_id" className="input" defaultValue="">
          <option value="">No project / not sure</option>
          {jobs.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
        </select>
      </label>
      <label className="label">What was wrong<textarea name="reason" required minLength={3} maxLength={2000} className="input min-h-24" /></label>
      {error && <p className="font-semibold text-bronze">{error}</p>}
      <button className="btn-ink" disabled={pending}>{pending ? "Sending…" : "Send to supervisor"}</button>
    </form>
  );
}
