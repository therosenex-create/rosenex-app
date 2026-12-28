import { requireRole } from "@/lib/auth";
import { fmtDateTime } from "@/lib/format";
import { loadDirectory } from "@/lib/directory";

type Row = { id: number; actor_id: string | null; action: string; table_name: string; row_id: string | null; changes: Record<string, unknown> | null; created_at: string };
const TABLES: Record<string, string> = { profiles: "Person", staff_invites: "Invitation", leads: "Inquiry", bid_requests: "Portal request", bids: "Bid", jobs: "Job", time_entries: "Time punch", announcements: "Board post" };
const HIDE = new Set(["id", "created_at", "updated_at", "submitter_ip"]);

function summary(r: Row) {
  if (!r.changes) return "";
  if (r.action === "update") {
    return Object.entries(r.changes).map(([k, v]) => {
      if (typeof v === "object" && v && "to" in v) { const c = v as { from: unknown; to: unknown }; return `${k}: ${fmt(c.from)} → ${fmt(c.to)}`; }
      return `${k} ${String(v)}`;
    }).join(" · ");
  }
  return Object.entries(r.changes).filter(([k, v]) => !HIDE.has(k) && v !== null && v !== "" && typeof v !== "object").slice(0, 6).map(([k, v]) => `${k}: ${fmt(v)}`).join(" · ");
}
const fmt = (v: unknown) => { const s = v === null || v === undefined ? "empty" : String(v); return s.length > 60 ? s.slice(0, 57) + "…" : s; };

export default async function Audit({ searchParams }: PageProps<"/office/audit">) {
  const sp = await searchParams;
  const table = typeof sp.table === "string" && sp.table in TABLES ? sp.table : "";
  const { supabase } = await requireRole(["admin"]);
  let q = supabase.from("audit_log").select("*").order("created_at", { ascending: false }).limit(300);
  if (table) q = q.eq("table_name", table);
  const [{ data }, people] = await Promise.all([q, loadDirectory(supabase)]);
  const who = (id: string | null) => { if (!id) return "Website / system"; const p = people?.find((x) => x.id === id); return p?.full_name || p?.email || "Unknown"; };
  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Office records</p>
      <h1 className="h-page mt-1">Audit log</h1>
      <p className="mt-2 max-w-2xl text-mut">Who changed what, and when. Latest 300 entries. Records cannot be edited or deleted from the app.</p>
      <form className="mt-4 flex items-end gap-2"><label className="label w-60">Record type<select name="table" defaultValue={table} className="input"><option value="">All</option>{Object.entries(TABLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label><button className="btn">Filter</button></form>
      <div className="mt-4 overflow-x-auto"><table className="tbl min-w-[900px]">
        <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Record</th><th>Details</th></tr></thead>
        <tbody>{((data ?? []) as Row[]).map((r) => (
          <tr key={r.id}><td className="whitespace-nowrap">{fmtDateTime(r.created_at)}</td><td>{who(r.actor_id)}</td><td className="capitalize">{r.action}</td><td>{TABLES[r.table_name] ?? r.table_name}</td><td className="text-[14px]">{summary(r)}</td></tr>
        ))}{!data?.length && <tr><td colSpan={5} className="py-6 text-center text-mut">No entries yet.</td></tr>}</tbody>
      </table></div>
    </div>
  );
}
