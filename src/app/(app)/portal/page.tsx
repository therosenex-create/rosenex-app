import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { fmtDate, money } from "@/lib/format";
import StatusPill from "@/components/StatusPill";

export default async function Portal() {
  const { supabase, profile } = await requireRole(["customer", "employee", "admin"]);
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
        <Link href="/portal/new" className="btn-acc">New bid request</Link>
      </div>
      {quoted > 0 && <div className="mt-5 rounded-lg border-l-4 border-acc bg-paper p-4">{quoted} quote{quoted > 1 ? "s are" : " is"} ready for your review.</div>}
      {list.length ? (
        <div className="mt-6 overflow-x-auto">
          <table className="tbl min-w-[640px]">
            <thead><tr><th>Project</th><th>Agency / owner</th><th>Bid due</th><th>Status</th><th className="num">Quote</th></tr></thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id}>
                  <td><Link href={`/portal/requests/${r.id}`} className="font-semibold text-steel underline">{r.project_name}</Link></td>
                  <td>{r.agency || "—"}</td><td className="whitespace-nowrap">{fmtDate(r.bid_due)}</td>
                  <td><StatusPill status={r.status} /></td><td className="num">{r.quote_amount != null ? money(Number(r.quote_amount)) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="mt-8 rounded-xl border border-dashed border-line p-10 text-center text-mut">
          No requests yet. Start one and attach your plans, specs or bid documents.
          <div className="mt-4"><Link href="/portal/new" className="btn-acc">Start a bid request</Link></div>
        </div>
      )}
    </div>
  );
}
