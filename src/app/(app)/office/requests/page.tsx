import Link from "next/link";
import { OFFICE, requireRole } from "@/lib/auth";
import { fmtDate, fmtDateTime, money } from "@/lib/format";
import StatusPill from "@/components/StatusPill";
import { RecordBoard, RecordCard } from "@/components/RecordBoard";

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
      <RecordBoard empty="No portal requests yet.">
        {(reqs ?? []).map((r) => (
          <RecordCard key={r.id} title={<Link href={`/office/requests/${r.id}`} className="text-bronze-deep underline">{r.project_name}</Link>} meta={`${who(r.customer_id)} · ${r.agency || "No agency"} · due ${fmtDate(r.bid_due)} · received ${fmtDateTime(r.created_at)}`} aside={r.quote_amount != null ? money(Number(r.quote_amount)) : "Not entered"}>
            <StatusPill status={r.status} />
          </RecordCard>
        ))}
      </RecordBoard>
    </div>
  );
}
