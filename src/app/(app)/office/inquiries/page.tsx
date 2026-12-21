import Link from "next/link";
import { OFFICE, requireRole, isAssignableStaff } from "@/lib/auth";
import { fmtDate, fmtDateTime, money } from "@/lib/format";
import { LEAD_STATUSES, OPEN_LEAD, todayKey, type Lead } from "@/lib/leads";
import StatusPill from "@/components/StatusPill";

export default async function Inquiries({ searchParams }: PageProps<"/office/inquiries">) {
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const status = str("status"), owner = str("owner"), view = str("view"), q = str("q").toLowerCase();
  const { supabase, profile } = await requireRole(OFFICE);
  const [{ data }, { data: staff }] = await Promise.all([
    supabase.from("leads").select("*").order("created_at", { ascending: false }).limit(1000),
    supabase.from("profiles").select("id,full_name,email,active,access_state,employment_status").neq("role", "customer").order("full_name"),
  ]);
  const today = todayKey();
  let rows = (data ?? []) as Lead[];
  if (status) rows = rows.filter((l) => l.status === status);
  else if (view !== "all") rows = rows.filter((l) => OPEN_LEAD.includes(l.status));
  if (view === "action") rows = rows.filter((l) => l.status === "New" || (l.follow_up && l.follow_up <= today));
  if (owner === "me") rows = rows.filter((l) => l.assigned_to === profile.id);
  else if (owner === "none") rows = rows.filter((l) => !l.assigned_to);
  else if (owner) rows = rows.filter((l) => l.assigned_to === owner);
  if (q) rows = rows.filter((l) => [l.first_name, l.last_name, l.organization, l.email, l.project_type, l.description, l.location].join(" ").toLowerCase().includes(q));
  const assignable = (staff ?? []).filter(isAssignableStaff);
  const name = (id: string | null) => { const p = staff?.find((x) => x.id === id); return p ? p.full_name || p.email : "—"; };
  const total = rows.reduce((t, l) => t + Number(l.estimated_value ?? 0), 0);
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="h-page">Inquiries</h1><p className="text-mut">Every new-business inquiry: rosenex.co, the app, phone, email and referrals.</p></div>
        <Link href="/office/inquiries/new" className="btn-bronze">Log an inquiry</Link>
      </div>
      <form className="card mt-5 grid items-end gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_180px_200px_200px_auto]">
        <label className="label">Search<input name="q" defaultValue={q} className="input" placeholder="Name, agency, scope, location" /></label>
        <label className="label">Status<select name="status" defaultValue={status} className="input"><option value="">Open (all stages)</option>{LEAD_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
        <label className="label">Owner<select name="owner" defaultValue={owner} className="input"><option value="">Anyone</option><option value="me">Me</option><option value="none">Unassigned</option>{assignable.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}</select></label>
        <label className="label">Show<select name="view" defaultValue={view} className="input"><option value="">Open inquiries</option><option value="action">Needs action (new or follow-up due)</option><option value="all">All, including closed</option></select></label>
        <button className="btn-ink">Filter</button>
      </form>
      <p className="mt-4 text-[15px] text-mut">{rows.length} inquiries · estimated value {money(total, 0)}</p>
      <div className="mt-2 overflow-x-auto"><table className="tbl min-w-[960px]">
        <thead><tr><th>Contact / organization</th><th>Project type</th><th>Source</th><th>Received</th><th>Owner</th><th>Follow up</th><th>Priority</th><th>Status</th><th className="num">Est. value</th></tr></thead>
        <tbody>{rows.map((l) => (
          <tr key={l.id}>
            <td><Link href={`/office/inquiries/${l.id}`} className="font-semibold text-bronze-deep underline">{l.organization || `${l.first_name} ${l.last_name}`}</Link>{l.organization && <div className="text-[13px] text-mut">{l.first_name} {l.last_name}</div>}</td>
            <td>{l.project_type || "—"}</td><td>{l.source}</td><td className="whitespace-nowrap">{fmtDateTime(l.created_at)}</td><td>{name(l.assigned_to)}</td>
            <td className={`whitespace-nowrap ${l.follow_up && l.follow_up <= today && OPEN_LEAD.includes(l.status) ? "font-semibold text-bronze" : ""}`}>{fmtDate(l.follow_up)}</td>
            <td><StatusPill status={l.priority} /></td><td><StatusPill status={l.status} /></td><td className="num">{l.estimated_value != null ? money(Number(l.estimated_value), 0) : "—"}</td>
          </tr>
        ))}{!rows.length && <tr><td colSpan={9} className="py-6 text-center text-mut">No inquiries match.</td></tr>}</tbody>
      </table></div>
    </div>
  );
}
