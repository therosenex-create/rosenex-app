import Link from "next/link";
import { EVERYONE, requireRole } from "@/lib/auth";
import { fmtDate, money } from "@/lib/format";
import StatusPill from "@/components/StatusPill";
import { RecordBoard, RecordCard } from "@/components/RecordBoard";

export default async function Portal() {
  const { supabase, profile } = await requireRole(EVERYONE, { skipMfa: true });
  const { data: reqs } = await supabase.from("bid_requests").select("*").eq("customer_id", profile.id).order("created_at", { ascending: false });
  const list = reqs ?? [];
  const quoted = list.filter((r) => r.status === "Quote sent").length;
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h-page">My bid requests</h1>
          <p className="mt-1 text-mut">{profile.company || profile.full_name}. Rosenex responds within one business day.</p>
        </div>
        <Link href="/portal/new" className="btn-ink">New bid request</Link>
      </div>
      {quoted > 0 && <div className="mt-5 rounded-md border border-bronze/30 bg-[#F4EDE3] px-4 py-3 text-bronze-deep">{quoted} quote{quoted > 1 ? "s are" : " is"} ready for your review.</div>}
      {list.length ? (
        <RecordBoard>
          {list.map((r) => (
            <RecordCard key={r.id} title={<Link href={`/portal/requests/${r.id}`} className="text-bronze-deep underline">{r.project_name}</Link>} meta={`${r.agency || "Agency not entered"} · bid due ${fmtDate(r.bid_due)}`} aside={r.quote_amount != null ? money(Number(r.quote_amount)) : "Not entered"}>
              <StatusPill status={r.status} />
            </RecordCard>
          ))}
        </RecordBoard>
      ) : (
        <div className="mt-8 rounded-md border border-dashed border-line bg-white p-10 text-center text-mut">
          No requests yet. Start one and attach your plans, specs or bid documents.
          <div className="mt-4"><Link href="/portal/new" className="btn-ink">Start a bid request</Link></div>
        </div>
      )}
    </div>
  );
}
