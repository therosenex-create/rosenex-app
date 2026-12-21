import Link from "next/link";
import { notFound } from "next/navigation";
import { isAdmin, OFFICE, requireRole, isAssignableStaff } from "@/lib/auth";
import { fmtDate, fmtDateTime, money } from "@/lib/format";
import { LEAD_STATUSES, PRIORITIES, type Lead } from "@/lib/leads";
import StatusPill from "@/components/StatusPill";
import { addInquiryNote, deleteInquiry, inquiryToBid, updateInquiry } from "../../actions";

type Activity = { id: string; author_id: string | null; kind: string; body: string; created_at: string };
const KIND_LABEL: Record<string, string> = { note: "Note", call: "Call", email: "Email", meeting: "Meeting", status: "Status", assign: "Owner", system: "System" };

export default async function Inquiry({ params }: PageProps<"/office/inquiries/[id]">) {
  const { id } = await params;
  const { supabase, profile } = await requireRole(OFFICE);
  const { data } = await supabase.from("leads").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const l = data as Lead;
  const [{ data: acts }, { data: staff }] = await Promise.all([
    supabase.from("lead_activity").select("*").eq("lead_id", id).order("created_at", { ascending: false }),
    supabase.from("profiles").select("id,full_name,email,active,access_state,employment_status").neq("role", "customer").order("full_name"),
  ]);
  const assignable = (staff ?? []).filter(isAssignableStaff);
  const name = (uid: string | null) => { const p = staff?.find((x) => x.id === uid); return p ? p.full_name || p.email : uid ? "Former staff" : "Website"; };
  return (
    <div className="max-w-6xl">
      <Link href="/office/inquiries" className="text-sm font-semibold text-bronze-deep">← Inquiries</Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="h-page">{l.organization || `${l.first_name} ${l.last_name}`}</h1>
        <StatusPill status={l.status} /><StatusPill status={l.priority} />
      </div>
      <p className="text-mut">{l.source} · received {fmtDateTime(l.created_at)} · updated {fmtDateTime(l.updated_at)}</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <section className="card grid gap-3 sm:grid-cols-2">
            <div><div className="label">Contact</div><b>{l.first_name} {l.last_name}</b></div>
            <div><div className="label">Organization / agency</div>{l.organization || "—"}</div>
            <div><div className="label">Email</div><a href={`mailto:${l.email}`} className="text-bronze-deep underline">{l.email}</a></div>
            <div><div className="label">Phone</div>{l.phone ? <a href={`tel:${l.phone}`} className="text-bronze-deep underline">{l.phone}</a> : "—"}</div>
            <div><div className="label">Project type</div>{l.project_type || "—"}</div>
            <div><div className="label">Location</div>{l.location || "—"}</div>
            <div><div className="label">Bid / decision date</div>{fmtDate(l.bid_due)}</div>
            <div><div className="label">Estimated value</div>{l.estimated_value != null ? money(Number(l.estimated_value), 0) : "—"}</div>
            <div className="sm:col-span-2"><div className="label">Scope</div><p className="whitespace-pre-wrap">{l.description}</p></div>
          </section>

          <section className="card">
            <h2 className="h-sec">Activity</h2>
            <form action={addInquiryNote} className="mt-3 grid gap-3 sm:grid-cols-[140px_1fr_auto] sm:items-end">
              <input type="hidden" name="id" value={l.id} />
              <label className="label">Type<select name="kind" className="input" defaultValue="note"><option value="note">Note</option><option value="call">Call</option><option value="email">Email</option><option value="meeting">Meeting</option></select></label>
              <label className="label">What happened<input name="body" required className="input" placeholder="Called, walked site Tuesday, sending quote Friday" /></label>
              <button className="btn-ink">Add</button>
            </form>
            <ol className="mt-4 divide-y divide-line">
              {((acts ?? []) as Activity[]).map((a) => (
                <li key={a.id} className="grid gap-1 py-3 sm:grid-cols-[120px_1fr]">
                  <span className="text-[13px] text-mut">{fmtDateTime(a.created_at)}</span>
                  <span><span className="pill mr-2">{KIND_LABEL[a.kind] ?? a.kind}</span><span className="whitespace-pre-wrap">{a.body}</span><span className="block text-[13px] text-mut">{name(a.author_id)}</span></span>
                </li>
              ))}
              {!acts?.length && <li className="py-3 text-mut">No activity yet.</li>}
            </ol>
          </section>
        </div>

        <aside className="space-y-4">
          <form action={updateInquiry} className="card grid gap-3">
            <h2 className="h-sec">Manage</h2>
            <input type="hidden" name="id" value={l.id} />
            <label className="label">Status<select name="status" defaultValue={l.status} className="input">{LEAD_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
            <label className="label">Owner<select name="assigned_to" defaultValue={l.assigned_to ?? ""} className="input"><option value="">Unassigned</option>{assignable.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}</select></label>
            <label className="label">Priority<select name="priority" defaultValue={l.priority} className="input">{PRIORITIES.map((s) => <option key={s}>{s}</option>)}</select></label>
            <label className="label">Next follow-up<input type="date" name="follow_up" defaultValue={l.follow_up ?? ""} className="input" /></label>
            <label className="label">Bid / decision date<input type="date" name="bid_due" defaultValue={l.bid_due ?? ""} className="input" /></label>
            <label className="label">Estimated value ($)<input name="estimated_value" defaultValue={l.estimated_value ?? ""} inputMode="decimal" className="input" /></label>
            <label className="label">Location<input name="location" defaultValue={l.location ?? ""} className="input" /></label>
            <button className="btn-ink">Save</button>
            <p className="text-[13px] text-mut">Changing the owner notifies them in the app.</p>
          </form>
          <form action={inquiryToBid} className="card">
            <input type="hidden" name="id" value={l.id} />
            <h2 className="h-sec">Estimate it</h2>
            <p className="mt-1 text-[15px] text-mut">{l.bid_id ? "This inquiry has a Bid Desk estimate." : "Start a Bid Desk estimate pre-filled from this inquiry. Status moves to Quoting."}</p>
            <button className="btn-bronze mt-3">{l.bid_id ? "Open bid" : "Start estimate"}</button>
          </form>
          {isAdmin(profile.role) && (
            <form action={deleteInquiry} className="card">
              <input type="hidden" name="id" value={l.id} />
              <h2 className="text-lg font-bold text-ink">Delete</h2>
              <p className="mt-1 text-[13px] text-mut">For spam or duplicates only. Use status Closed or Lost for real inquiries.</p>
              <label className="mt-3 flex items-center gap-2 text-[15px]"><input type="checkbox" name="confirm" required className="h-5 w-5" /> Yes, delete it permanently</label>
              <button className="btn mt-3">Delete inquiry</button>
            </form>
          )}
        </aside>
      </div>
    </div>
  );
}
