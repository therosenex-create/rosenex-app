import Link from "next/link";
import { STAFF, isOffice, requireRole } from "@/lib/auth";
import { fmtDate, money } from "@/lib/format";
import { APPROVAL_KINDS, OFFICE_KINDS, PURCHASE_LIMIT_PM, approverRoles, type Approval } from "@/lib/approvals";
import StatusPill from "@/components/StatusPill";
import Flash from "@/components/Flash";
import { createApproval } from "./actions";
import { loadDirectory } from "@/lib/directory";

export default async function Approvals({ searchParams }: PageProps<"/approvals">) {
  const sp = await searchParams;
  const { supabase, profile } = await requireRole(STAFF);
  const office = isOffice(profile.role);
  const view = typeof sp.view === "string" ? sp.view : office ? "waiting" : "mine";
  const [{ data }, { data: projects }, { data: people }] = await Promise.all([
    supabase.from("approvals").select("*").order("created_at", { ascending: false }).limit(500),
    supabase.from("jobs").select("id,name,active").order("name"),
    loadDirectory(supabase).then((data) => ({ data })),
  ]);
  const all = (data ?? []) as Approval[];
  const canDecide = (a: Approval) => a.requested_by !== profile.id && approverRoles(a.kind, a.amount).includes(profile.role);
  const waiting = all.filter((a) => a.status === "Pending" && canDecide(a));
  const rows = view === "waiting" ? waiting : view === "all" && office ? all : all.filter((a) => a.requested_by === profile.id);
  const name = (id: string | null) => { const p = people?.find((x) => x.id === id); return p?.full_name || p?.email || "—"; };
  const pname = (id: string | null) => projects?.find((x) => x.id === id)?.name;
  const kinds = APPROVAL_KINDS.filter((k) => office || !OFFICE_KINDS.includes(k));
  const tabs: [string, string][] = [...(waiting.length || office ? [["waiting", `Waiting on me (${waiting.length})`] as [string, string]] : []), ["mine", "My requests"], ...(office ? [["all", "All requests"] as [string, string]] : [])];

  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Work</p>
      <h1 className="h-page mt-1">Approvals</h1>
      <p className="mt-2 max-w-2xl text-mut">Time off, purchases, change orders and bid sign-off. Each request goes to the people allowed to approve it.</p>
      <Flash sp={sp} />
      <div className="mt-4 flex flex-wrap gap-1 border-b border-line">{tabs.map(([k, l]) => <Link key={k} href={`/approvals?view=${k}`} className={`tab ${view === k ? "tab-on" : ""}`}>{l}</Link>)}</div>

      <details className="card mt-5" open={!all.some((a) => a.requested_by === profile.id) && !office}>
        <summary className="cursor-pointer font-semibold text-ink">New request</summary>
        <form action={createApproval} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="label">Type<select name="kind" className="input" defaultValue="Time off">{kinds.map((k) => <option key={k}>{k}</option>)}</select></label>
          <label className="label lg:col-span-2">Title<input name="title" required maxLength={200} className="input" placeholder="e.g. Dec 22-26 vacation, or Rent compact track loader" /></label>
          <label className="label">Amount ($, purchases/change orders)<input name="amount" inputMode="decimal" className="input" placeholder="0.00" /></label>
          <label className="label">Project (optional)<select name="project_id" className="input" defaultValue=""><option value="">None</option>{projects?.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="label">First day (time off)<input type="date" name="start_date" className="input" /></label>
          <label className="label">Last day<input type="date" name="end_date" className="input" /></label>
          <label className="label sm:col-span-2 lg:col-span-4">Details<textarea name="details" rows={3} maxLength={4000} className="input" placeholder="Why it's needed, vendor, quote number, scope of the change..." /></label>
          <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13px] text-mut">Time off and purchases up to {money(PURCHASE_LIMIT_PM, 0)} go to project managers and executives. Larger purchases, change orders and bid sign-off go to executives.</p>
            <button className="btn-bronze">Send request</button>
          </div>
        </form>
      </details>

      <div className="mt-5 overflow-x-auto"><table className="tbl min-w-[760px]">
        <thead><tr><th>Request</th><th>Type</th><th>From</th><th className="num">Amount</th><th>Dates</th><th>Status</th></tr></thead>
        <tbody>{rows.map((a) => (
          <tr key={a.id}>
            <td><Link href={`/approvals/${a.id}`} className="font-semibold text-bronze-deep underline">{a.title}</Link>{pname(a.project_id) && <span className="block text-[13px] text-mut">{pname(a.project_id)}</span>}</td>
            <td>{a.kind}</td><td>{name(a.requested_by)}</td>
            <td className="num">{a.amount != null ? money(Number(a.amount)) : "—"}</td>
            <td className="whitespace-nowrap">{a.start_date ? `${fmtDate(a.start_date)}${a.end_date && a.end_date !== a.start_date ? ` to ${fmtDate(a.end_date)}` : ""}` : fmtDate(a.created_at)}</td>
            <td><StatusPill status={a.status} /></td>
          </tr>
        ))}{!rows.length && <tr><td colSpan={6} className="py-6 text-center text-mut">{view === "waiting" ? "Nothing is waiting on you." : "No requests yet."}</td></tr>}</tbody>
      </table></div>
    </div>
  );
}
