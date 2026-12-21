import Link from "next/link";
import { notFound } from "next/navigation";
import { OFFICE, requireRole } from "@/lib/auth";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { listRequestFiles } from "@/lib/files";
import StatusPill from "@/components/StatusPill";
import RequestThread from "@/components/RequestThread";
import Flash from "@/components/Flash";
import { requestToBid, updateRequest } from "../../actions";

const STATUSES = ["Received", "Reviewing", "Quote sent", "Bid submitted", "Accepted", "Awarded", "Not selected", "Declined", "Withdrawn"];

export default async function AdminRequest({ params, searchParams }: PageProps<"/office/requests/[id]">) {
  const sp = await searchParams;
  const { id } = await params;
  const { supabase, profile } = await requireRole(OFFICE);
  const { data: r } = await supabase.from("bid_requests").select("*").eq("id", id).single();
  if (!r) notFound();
  const [{ data: c }, files] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", r.customer_id).single(),
    listRequestFiles(supabase, r.customer_id, r.id),
  ]);
  return (
    <div className="max-w-5xl">
      <Link href="/office/requests" className="text-sm font-semibold text-bronze-deep">← Portal requests</Link>
      <div className="mt-2 flex flex-wrap items-center gap-3"><h1 className="h-page">{r.project_name}</h1><StatusPill status={r.status} /></div>
      <p className="text-mut">Received {fmtDateTime(r.created_at)} · Updated {fmtDateTime(r.updated_at)}</p>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <section className="card grid gap-3 sm:grid-cols-2">
            <div><div className="label">Agency / owner</div>{r.agency || "—"}</div>
            <div><div className="label">Location</div>{r.location || "—"}</div>
            <div><div className="label">Project type</div>{r.project_type || "—"}</div>
            <div><div className="label">Bid due</div>{fmtDate(r.bid_due)}</div>
            <div><div className="label">Bond required</div>{r.bond_required ? "Yes" : "No"}</div>
            <div><div className="label">Prevailing wage</div>{r.prevailing_wage ? "Yes" : "No"}</div>
            <div className="sm:col-span-2"><div className="label">Scope</div><p className="whitespace-pre-wrap">{r.description || "—"}</p></div>
            {r.plans_url && /^https:\/\//.test(r.plans_url) && <div className="sm:col-span-2"><div className="label">Plans link</div><a href={r.plans_url} target="_blank" rel="noreferrer" className="break-all text-bronze-deep underline">{r.plans_url}</a></div>}
          </section>
          <section className="card">
            <h2 className="h-sec">Documents</h2>
            {files.length ? <ul className="mt-2 divide-y divide-line">{files.map((f) => (
              <li key={f.name} className="flex justify-between gap-3 py-2"><span className="break-all">{f.name} <span className="text-[13px] text-mut">{(f.size / 1048576).toFixed(1)} MB</span></span>{f.url && <a href={f.url} target="_blank" rel="noreferrer" className="font-semibold text-bronze-deep underline">Open</a>}</li>
            ))}</ul> : <p className="mt-2 text-mut">No files attached.</p>}
          </section>
          <section className="card">
            <h2 className="h-sec">Customer</h2>
            <p className="mt-1"><b>{c?.full_name || "—"}</b>{c?.company && ` · ${c.company}`}</p>
            <p className="text-[15px]">{c?.email && <a href={`mailto:${c.email}`} className="underline">{c.email}</a>}{c?.phone && <> · <a href={`tel:${c.phone}`} className="underline">{c.phone}</a></>}</p>
          </section>
        </div>
        <aside className="space-y-4">
          <form action={updateRequest} className="card grid gap-3">
            <h2 className="h-sec">Respond</h2>
            <input type="hidden" name="id" value={r.id} />
            <label className="label">Status<select name="status" defaultValue={r.status} className="input">{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
            <label className="label">Quote / bid amount ($)<input name="quote_amount" defaultValue={r.quote_amount ?? ""} inputMode="decimal" className="input" /></label>
            <label className="label">Message to customer<textarea name="response" rows={6} defaultValue={r.response ?? ""} className="input" placeholder="Scope included, exclusions, schedule, validity (30 days)" /></label>
            <button className="btn-ink">Save &amp; update customer</button>
            <p className="text-[13px] text-mut">The customer sees status, amount and message in their portal. Set status to &ldquo;Quote sent&rdquo; to let them accept.</p>
          </form>
          <form action={requestToBid} className="card">
            <input type="hidden" name="id" value={r.id} />
            <h2 className="h-sec">Estimate it</h2>
            <p className="mt-1 text-[15px] text-mut">{r.bid_id ? "This request already has a bid in the Bid Desk." : "Create a Bid Desk estimate pre-filled from this request."}</p>
            <button className="btn-bronze mt-3">{r.bid_id ? "Open bid" : "Create bid"}</button>
          </form>
        </aside>
      </div>
      <Flash sp={sp} />
      <RequestThread supabase={supabase} requestId={r.id} meId={profile.id} customerId={r.customer_id} />
    </div>
  );
}
