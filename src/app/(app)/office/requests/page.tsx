import Link from "next/link";
import { OFFICE, requireRole } from "@/lib/auth";
import { fmtDate, fmtDateTime, money } from "@/lib/format";
import StatusPill from "@/components/StatusPill";

export default async function Requests() {
  const { supabase } = await requireRole(OFFICE);
  const [{ data: reqs }, { data: people }] = await Promise.all([
    supabase.from("bid_requests").select("*").order("created_at", { ascending: false }),
    supabase.from("profiles").select("id,full_name,company,email"),
  ]);
  const who = (id: string) => { const p = people?.find((x) => x.id === id); return p ? p.company || p.full_name || p.email : "—"; };
  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Pipeline</p>
      <h1 className="h-page mt-1">Portal bid requests</h1>
      <p className="mt-2 max-w-2xl text-mut">Requests customers submit through their portal account, with plans attached. Website and phone inquiries are in <Link href="/office/inquiries" className="text-bronze-deep underline">Inquiries</Link>.</p>
      <div className="mt-5 overflow-x-auto"><table className="tbl min-w-[800px]">
        <thead><tr><th>Project</th><th>Customer</th><th>Agency</th><th>Bid due</th><th>Received</th><th>Status</th><th className="num">Quote</th></tr></thead>
        <tbody>{(reqs ?? []).map((r) => (
          <tr key={r.id}><td><Link href={`/office/requests/${r.id}`} className="font-semibold text-bronze-deep underline">{r.project_name}</Link></td><td>{who(r.customer_id)}</td><td>{r.agency || "—"}</td>
            <td className="whitespace-nowrap">{fmtDate(r.bid_due)}</td><td className="whitespace-nowrap">{fmtDateTime(r.created_at)}</td><td><StatusPill status={r.status} /></td><td className="num">{r.quote_amount != null ? money(Number(r.quote_amount)) : "—"}</td></tr>
        ))}{!reqs?.length && <tr><td colSpan={7} className="py-6 text-center text-mut">No portal requests yet.</td></tr>}</tbody>
      </table></div>
    </div>
  );
}
