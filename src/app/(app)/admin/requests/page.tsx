import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { fmtDate, fmtDateTime, money } from "@/lib/format";
import StatusPill from "@/components/StatusPill";
import { updateLead } from "../actions";

export default async function Requests() {
  const { supabase } = await requireRole(["admin"]);
  const [{ data: reqs }, { data: leads }, { data: people }] = await Promise.all([
    supabase.from("bid_requests").select("*").order("created_at", { ascending: false }),
    supabase.from("leads").select("*").order("created_at", { ascending: false }).limit(100),
    supabase.from("profiles").select("id,full_name,company,email"),
  ]);
  const who = (id: string) => { const p = people?.find((x) => x.id === id); return p ? p.company || p.full_name || p.email : "—"; };
  return (
    <div>
      <h1 className="h-page">Requests &amp; leads</h1>
      <h2 className="h-sec mt-6">Portal bid requests</h2>
      <div className="mt-3 overflow-x-auto"><table className="tbl min-w-[800px]">
        <thead><tr><th>Project</th><th>Customer</th><th>Agency</th><th>Bid due</th><th>Received</th><th>Status</th><th className="num">Quote</th></tr></thead>
        <tbody>{(reqs ?? []).map((r) => (
          <tr key={r.id}><td><Link href={`/admin/requests/${r.id}`} className="font-semibold text-steel underline">{r.project_name}</Link></td><td>{who(r.customer_id)}</td><td>{r.agency || "—"}</td>
            <td className="whitespace-nowrap">{fmtDate(r.bid_due)}</td><td className="whitespace-nowrap">{fmtDateTime(r.created_at)}</td><td><StatusPill status={r.status} /></td><td className="num">{r.quote_amount != null ? money(Number(r.quote_amount)) : "—"}</td></tr>
        ))}{!reqs?.length && <tr><td colSpan={7} className="py-6 text-center text-mut">No portal requests yet.</td></tr>}</tbody>
      </table></div>

      <h2 className="h-sec mt-10">Website contact form leads</h2>
      <div className="mt-3 space-y-3">{(leads ?? []).map((l) => (
        <div key={l.id} className="card grid gap-2 md:grid-cols-[1fr_auto]">
          <div>
            <div className="flex flex-wrap items-center gap-2"><b>{l.first_name} {l.last_name}</b>{l.organization && <span className="text-mut">· {l.organization}</span>}<StatusPill status={l.status} /></div>
            <div className="text-sm text-mut">{l.project_type || "No type"} · {fmtDateTime(l.created_at)} · <a href={`mailto:${l.email}`} className="underline">{l.email}</a>{l.phone && <> · <a href={`tel:${l.phone}`} className="underline">{l.phone}</a></>}</div>
            <p className="mt-1 whitespace-pre-wrap text-[15px]">{l.description}</p>
          </div>
          <form action={updateLead} className="flex items-start gap-2">
            <input type="hidden" name="id" value={l.id} />
            <select name="status" defaultValue={l.status} className="input w-auto">{["New", "Contacted", "Converted", "Closed"].map((s) => <option key={s}>{s}</option>)}</select>
            <button className="btn">Save</button>
          </form>
        </div>
      ))}{!leads?.length && <p className="text-mut">No leads yet.</p>}</div>
    </div>
  );
}
