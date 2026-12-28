import Link from "next/link";
import { OFFICE, requireRole } from "@/lib/auth";
import { bidAmountsEntered, calc, OPEN, TEMPLATES, BID_STATUSES, type Bid } from "@/lib/bid";
import { daysTo, fmtDate, money } from "@/lib/format";
import StatusPill from "@/components/StatusPill";
import { createBid } from "../actions";
import { PageHeader } from "@/components/ui";
import RingStat from "@/components/RingStat";

export default async function Bids({ searchParams }: PageProps<"/office/bids">) {
  const sp = await searchParams;
  const show = typeof sp.show === "string" ? sp.show : "open";
  const q = typeof sp.q === "string" ? sp.q.toLowerCase() : "";
  const { supabase } = await requireRole(OFFICE);
  const { data } = await supabase.from("bids").select("*").order("due_date", { ascending: true, nullsFirst: false });
  let rows = (data ?? []) as Bid[];
  if (show === "open") rows = rows.filter((b) => OPEN.includes(b.status));
  else if (show !== "all") rows = rows.filter((b) => b.status === show);
  if (q) rows = rows.filter((b) => [b.name, b.agency, b.bid_no, b.location].join(" ").toLowerCase().includes(q));
  return (
    <div>
      <PageHeader eyebrow="Estimating" title="Bid Desk" actions={
        <form action={createBid} className="flex flex-wrap gap-2">
          <select name="template" className="input w-auto">{Object.entries(TEMPLATES).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}</select>
          <button className="btn-bronze">New bid</button>
        </form>
      } />
      <div className="mt-5 grid gap-3 md:grid-cols-3">
        <RingStat label="Shown bids" value={String(rows.length)} hint={`${(data ?? []).length} bids on file`} pct={(data ?? []).length ? rows.length / (data ?? []).length : null} />
        <RingStat label="Priced bids" value={String(rows.filter((b) => bidAmountsEntered(b)).length)} hint="Bids with quantity and cost entered" pct={rows.length ? rows.filter((b) => bidAmountsEntered(b)).length / rows.length : null} />
        <RingStat label="Due in 7 days" value={String(rows.filter((b) => { const d = daysTo(b.due_date); return d !== null && d >= 0 && d <= 7; }).length)} hint="From stored due dates" pct={null} />
      </div>
      <form className="mt-5 flex flex-wrap gap-3">
        <label className="label w-full max-w-xs">Search<input name="q" defaultValue={q} className="input" placeholder="Project, agency, bid no." /></label>
        <label className="label w-full max-w-[200px]">Show
          <select name="show" defaultValue={show} className="input"><option value="open">Open bids</option><option value="all">All</option>{BID_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        </label>
        <button className="btn self-end">Filter</button>
      </form>
      {rows.length ? (
        <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((b) => {
            const d = daysTo(b.due_date);
            const un = (b.addenda ?? []).filter((a) => !a.ack).length;
            const hot = d !== null && d >= 0 && d <= 7 && OPEN.includes(b.status);
            return (
              <Link key={b.id} href={`/office/bids/${b.id}`} className="card block transition hover:-translate-y-0.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-display text-[20px] font-medium tracking-tight">{b.name}</div>
                    <div className="mt-1 text-[13px] text-mut">{b.agency || "No agency"} · {b.bid_no || "No bid number"}</div>
                  </div>
                  <StatusPill status={b.status} />
                </div>
                <div className="mt-4 flex items-end justify-between gap-3">
                  <div>
                    <div className="text-[11px] uppercase tracking-[0.14em] text-mut">Bid total</div>
                    <div className="mt-1 font-display text-[22px] tabular-nums">{bidAmountsEntered(b) ? money(calc(b).total) : "Not entered"}</div>
                  </div>
                  <div className={`text-right text-[13px] ${hot ? "font-semibold text-bronze-deep" : "text-mut"}`}>{fmtDate(b.due_date)}{d !== null && d >= 0 && OPEN.includes(b.status) ? ` · ${d}d` : ""}</div>
                </div>
                {un > 0 && <p className="mt-3 text-[13px] font-semibold text-bronze-deep">{un} addend{un > 1 ? "a" : "um"} not acknowledged</p>}
              </Link>
            );
          })}
        </div>
      ) : <div className="mt-6 rounded-[20px] border border-dashed border-line p-10 text-center text-mut">No bids here. Pick a template and press New bid.</div>}
    </div>
  );
}
