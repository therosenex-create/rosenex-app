"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { clockIn, clockOut, toggleBreak } from "./actions";
import { workedMs, type Entry } from "@/lib/time";

type Job = { id: string; name: string; location: string | null };

const fmt = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

function getPosition(): Promise<{ lat: string; lng: string }> {
  return new Promise((res) => {
    if (!navigator.geolocation) return res({ lat: "", lng: "" });
    navigator.geolocation.getCurrentPosition(
      (p) => res({ lat: String(p.coords.latitude), lng: String(p.coords.longitude) }),
      () => res({ lat: "", lng: "" }),
      { timeout: 8000, maximumAge: 60000 },
    );
  });
}

export default function TimeClock({ shift, jobs }: { shift: Entry | null; jobs: Job[] }) {
  const [now, setNow] = useState(() => Date.now());
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [shareLoc, setShareLoc] = useState(true);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const run = (fn: (f: FormData) => Promise<void>) => {
    setError("");
    start(async () => {
      const f = new FormData(formRef.current ?? undefined);
      if (shareLoc) { const p = await getPosition(); f.set("lat", p.lat); f.set("lng", p.lng); }
      try { await fn(f); } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); }
    });
  };

  const onBreak = !!shift?.break_started;
  return (
    <form ref={formRef} onSubmit={(e) => e.preventDefault()} className={`rounded-2xl p-6 text-white ${shift ? (onBreak ? "bg-steel" : "bg-ok") : "bg-navy"}`}>
      <div className="text-sm font-semibold uppercase tracking-wide opacity-80">{shift ? (onBreak ? "On break" : "On the clock") : "Off the clock"}</div>
      <div className="mt-1 font-display text-[clamp(48px,8vw,72px)] font-bold tabular-nums leading-none">{shift ? fmt(workedMs(shift, now)) : "0:00:00"}</div>
      {shift && <p className="mt-2 opacity-90">{shift.job_name ?? "No job selected"} · since {new Date(shift.clock_in).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}{shift.break_minutes ? ` · ${shift.break_minutes} min break` : ""}</p>}
      {!shift && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="label text-slate-200">Job
            <select name="job_id" className="input text-navy" defaultValue={jobs[0]?.id ?? ""}>
              {jobs.map((j) => <option key={j.id} value={j.id}>{j.name}{j.location ? ` · ${j.location}` : ""}</option>)}
            </select>
          </label>
          <label className="label text-slate-200">Note (optional)<input name="note" className="input text-navy" placeholder="Task, equipment, crew" /></label>
        </div>
      )}
      {shift && <label className="label mt-4 text-slate-200">Note for this shift<input name="note" defaultValue={shift.note ?? ""} className="input text-navy" placeholder="Work completed, quantities, issues" /></label>}
      <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={shareLoc} onChange={(e) => setShareLoc(e.target.checked)} className="h-5 w-5" /> Record my location with this punch</label>
      {error && <p className="mt-3 rounded bg-white/15 p-2 text-sm font-semibold">{error}</p>}
      <div className="mt-5 flex flex-wrap gap-3">
        {!shift && <button type="button" onClick={() => run(clockIn)} disabled={pending || !jobs.length} className="btn-acc min-h-14 px-8 text-lg">Clock in</button>}
        {shift && <button type="button" onClick={() => run(async () => toggleBreak())} disabled={pending} className="btn min-h-14 px-6 text-lg">{onBreak ? "End break" : "Start break"}</button>}
        {shift && <button type="button" onClick={() => run(clockOut)} disabled={pending} className="btn-acc min-h-14 px-8 text-lg">Clock out</button>}
        {pending && <span className="self-center text-sm opacity-80">Saving…</span>}
      </div>
    </form>
  );
}
