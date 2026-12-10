import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { calc, OPEN, WON, type Bid } from "@/lib/bid";
import { daysTo, fmtDate, fmtTime, money } from "@/lib/format";
import { weekStart, workedMs, type Entry } from "@/lib/time";
import StatusPill from "@/components/StatusPill";

export default async function AdminHome() {
  const { supabase } = await requireRole(["admin"]);
  const [{ data: bids }, { data: reqs }, { data: leads }, { data: open }, { data: week }, { data: people }] = await Promise.all([
    supabase.from("bids").select("*"),
    supabase.from("bid_requests").select("id,project_name,status,created_at,bid_due").order("created_at", { ascending: false }).limit(50),
    supabase.from("leads").select("id,status").eq("status", "New"),
    supabase.from("time_entries").select("*").is("clock_out", null),
    supabase.from("time_entries").select("*").gte("clock_in", weekStart(0).toISOString()),
    supabase.from("profiles").select("id,full_name,email"),
  ]);
  const name = (id: string) => { const p = people?.find((x) => x.id === id); return p?.full_name || p?.email || "Unknown"; };
  const all = (bids ?? []) as Bid[];
  const openB = all.filter((b) => OPEN.includes(b.status));
  const won = all.filter((b) => WON.includes(b.status));
  const decided = all.filter((b) => [...WON, "Lost"].includes(b.status));
  const sum = (a: Bid[]) => a.reduce((t, b) => t + calc(b).total, 0);
  const upcoming = openB.filter((b) => b.due_date && (daysTo(b.due_date) ?? -1) >= 0).sort((a, b) => a.due_date!.localeCompare(b.due_date!)).slice(0, 5);
  const newReqs = (reqs ?? []).filter((r) => r.status === "Received");
  const crewHours = ((week ?? []) as Entry[]).reduce((t, e) => t + workedMs(e), 0) / 36e5;

  const kpi = (label: string, value: string, href?: string) => (
    <div className="bg-white p-4"><div className="text-[13px] text-mut">{label}</div><div className="font-display text-3xl font-bold whitespace-nowrap">{href ? <Link href={href} className="hover:underline">{value}</Link> : value}</div></div>
  );
  return (
    <div>
      <h1 className="h-page">Dashboard</h1>
      <div className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line md:grid-cols-3 lg:grid-cols-6">
        {kpi("Open bids", String(openB.length), "/admin/bids")}
        {kpi("Open bid value", money(sum(openB), 0))}
        {kpi("Awarded value", money(sum(won), 0))}
        {kpi("Win rate", decided.length ? `${Math.round((won.length / decided.length) * 100)}%` : "—")}
        {kpi("New requests & leads", String(newReqs.length + (leads?.length ?? 0)), "/admin/requests")}
        {kpi("Crew hours this week", crewHours.toFixed(1), "/admin/time")}
      </div>
      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        <section className="card">
          <h2 className="h-sec">Bids due next</h2>
          <ul className="mt-3 divide-y divide-line">{upcoming.map((b) => { const d = daysTo(b.due_date)!; return (
            <li key={b.id} className="flex justify-between gap-3 py-2"><Link href={`/admin/bids/${b.id}`} className="font-semibold text-steel underline">{b.name}</Link><span className={`whitespace-nowrap ${d <= 7 ? "font-semibold text-acc" : ""}`}>{fmtDate(b.due_date)} · {d}d</span></li>); })}
            {!upcoming.length && <li className="py-2 text-mut">No upcoming bid dates.</li>}</ul>
        </section>
        <section className="card">
          <h2 className="h-sec">New customer requests</h2>
          <ul className="mt-3 divide-y divide-line">{newReqs.slice(0, 6).map((r) => (
            <li key={r.id} className="flex justify-between gap-3 py-2"><Link href={`/admin/requests/${r.id}`} className="font-semibold text-steel underline">{r.project_name}</Link><StatusPill status={r.status} /></li>))}
            {!newReqs.length && <li className="py-2 text-mut">Nothing waiting.</li>}</ul>
        </section>
        <section className="card">
          <h2 className="h-sec">On the clock now</h2>
          <ul className="mt-3 divide-y divide-line">{((open ?? []) as Entry[]).map((e) => (
            <li key={e.id} className="flex justify-between gap-3 py-2"><span><b>{name(e.user_id)}</b><span className="block text-[13px] text-mut">{e.job_name ?? "No job"}{e.break_started ? " · on break" : ""}</span></span><span className="whitespace-nowrap">since {fmtTime(e.clock_in)}</span></li>))}
            {!open?.length && <li className="py-2 text-mut">Nobody is clocked in.</li>}</ul>
        </section>
      </div>
    </div>
  );
}
