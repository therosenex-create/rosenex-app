"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { clockIn, clockOut, toggleBreak } from "./actions";
import { projectLabel, workedMs, type Entry } from "@/lib/time";
import { defaultFitsShift, mealRequired, suggestedMealStatus, type MealStatus } from "@/lib/meal";
import { LOCATION_DISCLOSURE, type GpsStatus } from "@/lib/geo";

type Job = { id: string; name: string; location: string | null; job_no?: string | null };

const fmt = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

function getPosition(): Promise<{ lat: string; lng: string; acc: string; status: GpsStatus }> {
  return new Promise((res) => {
    if (!navigator.geolocation) return res({ lat: "", lng: "", acc: "", status: "unavailable" });
    navigator.geolocation.getCurrentPosition(
      (p) => res({
        lat: String(p.coords.latitude), lng: String(p.coords.longitude),
        acc: Number.isFinite(p.coords.accuracy) ? String(p.coords.accuracy) : "",
        status: "captured",
      }),
      (err) => res({ lat: "", lng: "", acc: "", status: err.code === 1 ? "permission_denied" : "failed" }),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 },
    );
  });
}

export default function TimeClock({
  shift, jobs, defaultJobId, employeeName,
}: { shift: Entry | null; jobs: Job[]; defaultJobId: string | null; employeeName: string }) {
  const [now, setNow] = useState(() => Date.now());
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [shareLoc, setShareLoc] = useState(true);
  const [jobId, setJobId] = useState(defaultJobId ?? jobs[0]?.id ?? "");
  const [picking, setPicking] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [mealStep, setMealStep] = useState(false);
  const [mealStatus, setMealStatus] = useState<MealStatus | "">("");
  const [mealStart, setMealStart] = useState("12:00");
  const [mealEnd, setMealEnd] = useState("12:30");
  const [restOk, setRestOk] = useState(true);
  const formRef = useRef<HTMLFormElement>(null);
  const selected = jobs.find((j) => j.id === jobId) ?? null;
  const today = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "America/Los_Angeles" });

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const run = (fn: (f: FormData) => Promise<void>) => {
    setError("");
    start(async () => {
      const f = new FormData(formRef.current ?? undefined);
      f.set("job_id", jobId);
      if (shareLoc) {
        const p = await getPosition();
        f.set("lat", p.lat); f.set("lng", p.lng); f.set("acc", p.acc); f.set("gps_status", p.status);
      } else {
        f.set("gps_status", "permission_denied");
      }
      try { await fn(f); setMealStep(false); } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); }
    });
  };

  const beginClockOut = () => {
    if (!shift) return;
    const suggested = suggestedMealStatus(shift.clock_in);
    setMealStatus(suggested ?? "");
    setMealStep(true);
  };

  const onBreak = !!shift?.break_started;
  const tone = shift ? (onBreak ? "bg-ink text-white" : "bg-ok text-white") : "border border-line bg-white text-ink";
  const labelTone = shift ? "text-white/70" : "text-mut";
  const needed = shift ? mealRequired(shift.clock_in) : false;
  const fits = shift ? defaultFitsShift(shift.clock_in) : false;

  return (
    <form ref={formRef} onSubmit={(e) => e.preventDefault()} className={`rounded-md p-6 ${tone}`}>
      <div className={`text-[12px] font-medium uppercase tracking-[0.16em] ${labelTone}`}>{employeeName} · {today}</div>
      <div className={`mt-2 text-[12px] font-medium uppercase tracking-[0.16em] ${labelTone}`}>{shift ? (onBreak ? "On break" : "Checked in") : "Checked out"}</div>
      <div className="mt-2 font-display text-[clamp(48px,8vw,72px)] font-medium tabular-nums leading-none tracking-tight">{shift ? fmt(workedMs(shift, now)) : "0:00:00"}</div>
      {shift && <p className="mt-3 text-white/85">{shift.job_name ?? "No job selected"} · since {new Date(shift.clock_in).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}{shift.break_minutes ? ` · ${shift.break_minutes} min break` : ""}</p>}

      {!shift && (
        <div className="mt-5">
          <button type="button" onClick={() => setPicking((v) => !v)} className="text-left text-[15px] underline decoration-bronze/40">
            Project: {selected ? projectLabel(selected.name, selected.job_no) : "No project"} · tap to change
          </button>
          {picking && (
            <label className="label mt-3">Project
              <select name="job_id" className="input" value={jobId} onChange={(e) => { setJobId(e.target.value); setPicking(false); }}>
                <option value="">No specific project</option>
                {jobs.map((j) => <option key={j.id} value={j.id}>{projectLabel(j.name, j.job_no)}{j.location ? ` · ${j.location}` : ""}</option>)}
              </select>
            </label>
          )}
        </div>
      )}

      {noteOpen ? (
        <label className={`label mt-4 ${labelTone}`}>Note (optional)
          <input name="note" defaultValue={shift?.note ?? ""} className="input text-ink" placeholder="Task, equipment, crew" />
        </label>
      ) : (
        <button type="button" onClick={() => setNoteOpen(true)} className={`mt-4 text-sm underline ${shift ? "text-white/80" : "text-bronze-deep"}`}>Add note</button>
      )}

      <p className={`mt-4 text-sm ${shift ? "text-white/80" : "text-mut"}`}>{LOCATION_DISCLOSURE}</p>
      <label className="mt-3 flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={shareLoc} onChange={(e) => setShareLoc(e.target.checked)} className="h-5 w-5" /> Record my location with this punch</label>
      {error && <p className={`mt-3 rounded-md p-2 text-sm font-medium ${shift ? "bg-white/15" : "bg-[#F4EDE3] text-bronze-deep"}`}>{error}</p>}

      {mealStep && shift ? (
        <div className="mt-5 space-y-3 rounded-md bg-white p-4 text-ink">
          <p className="font-semibold">Confirm your meal before check-out</p>
          {!needed ? <p className="text-sm text-mut">No meal break is needed for shifts of 5 hours or less.</p> : (
            <div className="grid gap-2">
              <label className="flex items-center gap-2 text-sm"><input type="radio" name="meal_choice" checked={mealStatus === "Taken as scheduled"} disabled={!fits} onChange={() => setMealStatus("Taken as scheduled")} /> Yes, 12:00 to 12:30</label>
              <label className="flex items-center gap-2 text-sm"><input type="radio" name="meal_choice" checked={mealStatus === "Taken at another time"} onChange={() => setMealStatus("Taken at another time")} /> I took it at another time</label>
              {mealStatus === "Taken at another time" && (
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="label">Meal start<input type="time" className="input" value={mealStart} onChange={(e) => setMealStart(e.target.value)} /></label>
                  <label className="label">Meal end<input type="time" className="input" value={mealEnd} onChange={(e) => setMealEnd(e.target.value)} /></label>
                </div>
              )}
              <label className="flex items-center gap-2 text-sm"><input type="radio" name="meal_choice" checked={mealStatus === "Not taken"} onChange={() => setMealStatus("Not taken")} /> I didn&apos;t get a meal break</label>
            </div>
          )}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={restOk} onChange={(e) => setRestOk(e.target.checked)} /> I got my rest breaks</label>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending || (needed && !mealStatus)} className="btn-ink min-h-14 px-8 text-lg" onClick={() => run(async (f) => {
              const status = needed ? mealStatus : "Not required";
              f.set("meal_status", status);
              f.set("rest_ok", restOk ? "yes" : "no");
              if (status === "Taken at another time") {
                const day = new Date(shift.clock_in).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
                f.set("meal_start", `${day}T${mealStart}`);
                f.set("meal_end", `${day}T${mealEnd}`);
              }
              await clockOut(f);
            })}>Confirm and check out</button>
            <button type="button" className="btn" onClick={() => setMealStep(false)}>Back</button>
          </div>
        </div>
      ) : (
        <div className="mt-5 flex flex-wrap gap-3">
          {!shift && <button type="button" onClick={() => run(clockIn)} disabled={pending} className="btn-ink min-h-16 w-full px-8 text-2xl sm:w-auto">CHECK IN</button>}
          {shift && <button type="button" onClick={beginClockOut} disabled={pending} className="inline-flex min-h-16 w-full items-center justify-center rounded-md bg-white px-8 text-2xl font-medium text-ink sm:w-auto">CHECK OUT</button>}
          {shift && <button type="button" onClick={() => run(async () => toggleBreak())} disabled={pending} className="btn min-h-11 px-6">{onBreak ? "End break" : "Start break"}</button>}
          {pending && <span className="self-center text-sm opacity-80">Saving…</span>}
        </div>
      )}
      <p className={`mt-4 text-sm ${shift ? "text-white/75" : "text-mut"}`}>
        <Link href="/crew/correction" className="underline">Report a missed or wrong punch</Link>
      </p>
    </form>
  );
}
