import Link from "next/link";
import { OFFICE, requireRole } from "@/lib/auth";
import { bidAmountsEntered, calc, OPEN, TEMPLATES, BID_STATUSES, type Bid } from "@/lib/bid";
import { daysTo, fmtDate, money } from "@/lib/format";
import StatusPill from "@/components/StatusPill";
import { createBid } from "../actions";
import { PageHeader } from "@/components/ui";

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
      <form className="mt-5 flex flex-wrap gap-3">
        <label className="label w-full max-w-xs">Search<input name="q" defaultValue={q} className="input" placeholder="Project, agency, bid no." /></label>
        <label className="label w-full max-w-[200px]">Show
          <select name="show" defaultValue={show} className="input"><option value="open">Open bids</option><option value="all">All</option>{BID_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        </label>
        <button className="btn self-end">Filter</button>
      </form>
      {rows.length ? (
        <div className="table-shell mt-5"><table className="tbl min-w-[760px]">
          <thead><tr><th>Project</th><th>Agency</th><th>Bid no.</th><th>Bid due</th><th>Status</th><th className="num">Bid total</th></tr></thead>
          <tbody>{rows.map((b) => { const d = daysTo(b.due_date); const un = (b.addenda ?? []).filter((a) => !a.ack).length; const hot = d !== null && d >= 0 && d <= 7 && OPEN.includes(b.status); return (
            <tr key={b.id}>
              <td><Link href={`/office/bids/${b.id}`} className="font-semibold text-bronze-deep underline">{b.name}</Link>{un > 0 && <div className="text-[13px] font-semibold text-bronze">{un} addend{un > 1 ? "a" : "um"} not acknowledged</div>}</td>
              <td>{b.agency || "—"}</td><td>{b.bid_no || "—"}</td>
              <td className={`whitespace-nowrap ${hot ? "font-semibold text-bronze" : ""}`}>{fmtDate(b.due_date)}{d !== null && d >= 0 && OPEN.includes(b.status) ? ` · ${d}d` : ""}</td>
              <td><StatusPill status={b.status} /></td><td className="num">{bidAmountsEntered(b) ? money(calc(b).total) : "Not entered"}</td>
            </tr>); })}</tbody>
        </table></div>
      ) : <div className="mt-6 rounded-xl border border-dashed border-line p-10 text-center text-mut">No bids here. Pick a template and press New bid.</div>}
    </div>
  );
}
