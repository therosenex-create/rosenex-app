import { requireRole } from "@/lib/auth";
import { fmtDateTime, fmtTime, fmtDate } from "@/lib/format";
import { serverNow, dayKey, weekDays, weekStart, workedMs, type Entry } from "@/lib/time";
import TimeClock from "./TimeClock";

export default async function Crew() {
  const { supabase, profile } = await requireRole(["employee", "admin"]);
  const ws = weekStart(0);
  const since = weekStart(1);
  const [{ data: jobs }, { data: entries }, { data: posts }] = await Promise.all([
    supabase.from("jobs").select("id,name,location").eq("active", true).order("name"),
    supabase.from("time_entries").select("*").eq("user_id", profile.id).gte("clock_in", since.toISOString()).order("clock_in", { ascending: false }),
    supabase.from("announcements").select("*").order("pinned", { ascending: false }).order("created_at", { ascending: false }).limit(6),
  ]);
  const list = (entries ?? []) as Entry[];
  const shift = list.find((e) => !e.clock_out) ?? null;
  const now = serverNow();
  const days = weekDays(ws);
  const byDay = Object.fromEntries(days.map((d) => [d, 0]));
  list.filter((e) => new Date(e.clock_in) >= ws).forEach((e) => { const k = dayKey(e.clock_in); if (k in byDay) byDay[k] += workedMs(e, now); });
  const weekH = Object.values(byDay).reduce((a, b) => a + b, 0) / 36e5;
  const maxH = Math.max(8, ...Object.values(byDay).map((v) => v / 36e5));

  return (
    <div>
      <h1 className="h-page">Time clock</h1>
      <p className="mb-6 mt-1 text-mut">Hi {profile.full_name?.split(" ")[0] || "there"}. Clock in at the job, take breaks, clock out when you leave.</p>
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <TimeClock shift={shift} jobs={jobs ?? []} />
        <section className="card">
          <div className="flex items-baseline justify-between"><h2 className="h-sec">This week</h2><b className="font-display text-3xl">{weekH.toFixed(2)} h</b></div>
          <ul className="mt-3 space-y-2">
            {days.map((d) => { const h = byDay[d] / 36e5; return (
              <li key={d} className="grid grid-cols-[90px_1fr_56px] items-center gap-2 text-[15px]">
                <span>{fmtDate(d).replace(/, \d{4}$/, "")}</span>
                <span className="h-3 rounded bg-paper"><span className="block h-3 rounded bg-steel" style={{ width: `${(h / maxH) * 100}%` }} /></span>
                <span className="num">{h.toFixed(2)}</span>
              </li>); })}
          </ul>
          {weekH > 40 && <p className="mt-3 text-sm font-semibold text-acc">Over 40 hours this week. Overtime rules apply.</p>}
        </section>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <section>
          <h2 className="h-sec">Recent shifts</h2>
          <div className="mt-3 overflow-x-auto"><table className="tbl min-w-[560px]">
            <thead><tr><th>Date</th><th>Job</th><th>In</th><th>Out</th><th className="num">Break</th><th className="num">Hours</th></tr></thead>
            <tbody>{list.map((e) => (
              <tr key={e.id}><td className="whitespace-nowrap">{fmtDate(dayKey(e.clock_in))}</td><td>{e.job_name ?? "—"}</td><td>{fmtTime(e.clock_in)}</td><td>{e.clock_out ? fmtTime(e.clock_out) : "open"}</td><td className="num">{e.break_minutes}m</td><td className="num">{(workedMs(e, now) / 36e5).toFixed(2)}</td></tr>
            ))}{!list.length && <tr><td colSpan={6} className="py-6 text-center text-mut">No shifts in the last two weeks.</td></tr>}</tbody>
          </table></div>
        </section>
        <section>
          <h2 className="h-sec">Company board</h2>
          <div className="mt-3 space-y-3">
            {(posts ?? []).map((p) => (
              <article key={p.id} className="card">
                <div className="flex items-center gap-2">{p.pinned && <span className="pill text-acc">Pinned</span>}<h3 className="text-xl font-bold text-navy">{p.title}</h3></div>
                {p.body && <p className="mt-1 whitespace-pre-wrap text-[15px]">{p.body}</p>}
                <p className="mt-2 text-[13px] text-mut">{fmtDateTime(p.created_at)}</p>
              </article>
            ))}
            {!posts?.length && <p className="text-mut">No announcements.</p>}
          </div>
        </section>
      </div>
    </div>
  );
}
