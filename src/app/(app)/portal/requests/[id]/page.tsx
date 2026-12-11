import Link from "next/link";
import { notFound } from "next/navigation";
import { EVERYONE, requireRole } from "@/lib/auth";
import { fmtDate, fmtDateTime, money } from "@/lib/format";
import { listRequestFiles } from "@/lib/files";
import StatusPill from "@/components/StatusPill";
import RequestThread from "@/components/RequestThread";
import Flash from "@/components/Flash";
import { setMyRequestStatus } from "../../actions";

const STEPS = ["Received", "Reviewing", "Quote sent", "Accepted"];

export default async function RequestDetail({ params, searchParams }: PageProps<"/portal/requests/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, profile } = await requireRole(EVERYONE);
  const { data: r } = await supabase.from("bid_requests").select("*").eq("id", id).eq("customer_id", profile.id).single();
  if (!r) notFound();
  const files = await listRequestFiles(supabase, r.customer_id, r.id);
  const step = STEPS.indexOf(r.status);
  return (
    <div className="max-w-4xl">
      <Link href="/portal" className="text-sm font-semibold text-steel">← My requests</Link>
      <Flash sp={sp} />
      {sp.sent && <div className="mt-4 rounded-lg border-l-4 border-ok bg-paper p-4">Request sent. Rosenex will respond within one business day.</div>}
      <div className="mt-3 flex flex-wrap items-center gap-3"><h1 className="h-page">{r.project_name}</h1><StatusPill status={r.status} /></div>
      <p className="mt-1 text-mut">Submitted {fmtDateTime(r.created_at)} · Last update {fmtDateTime(r.updated_at)}</p>

      {step >= 0 && (
        <ol className="mt-6 grid grid-cols-4 gap-2 text-center text-[13px] font-semibold">
          {STEPS.map((s, i) => (
            <li key={s} className={`rounded-md border-t-4 pt-2 ${i <= step ? "border-acc text-navy" : "border-line text-mut"}`}>{s}</li>
          ))}
        </ol>
      )}

      {(r.quote_amount != null || r.response) && (
        <section className="mt-6 rounded-xl bg-navy p-6 text-white">
          <h2 className="text-2xl font-bold">Response from Rosenex</h2>
          {r.quote_amount != null && <div className="mt-2 font-display text-5xl font-bold">{money(Number(r.quote_amount))}</div>}
          {r.response && <p className="mt-3 whitespace-pre-wrap text-slate-200">{r.response}</p>}
          {r.status === "Quote sent" && (
            <div className="mt-5 flex flex-wrap gap-3">
              <form action={setMyRequestStatus}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="Accepted" /><button className="btn-acc">Accept quote</button></form>
            </div>
          )}
        </section>
      )}

      <section className="card mt-6 grid gap-3 sm:grid-cols-2">
        <div><div className="label">Agency / owner</div>{r.agency || "—"}</div>
        <div><div className="label">Location</div>{r.location || "—"}</div>
        <div><div className="label">Project type</div>{r.project_type || "—"}</div>
        <div><div className="label">Bid due</div>{fmtDate(r.bid_due)}</div>
        <div><div className="label">Bond required</div>{r.bond_required ? "Yes" : "No"}</div>
        <div><div className="label">Prevailing wage</div>{r.prevailing_wage ? "Yes" : "No"}</div>
        <div className="sm:col-span-2"><div className="label">Scope</div><p className="whitespace-pre-wrap">{r.description || "—"}</p></div>
        {r.plans_url && /^https:\/\//.test(r.plans_url) && <div className="sm:col-span-2"><div className="label">Plans link</div><a href={r.plans_url} target="_blank" rel="noreferrer" className="break-all text-steel underline">{r.plans_url}</a></div>}
      </section>

      <section className="card mt-6">
        <h2 className="h-sec">Documents</h2>
        {files.length ? (
          <ul className="mt-2 divide-y divide-line">{files.map((f) => (
            <li key={f.name} className="flex justify-between gap-3 py-2"><span className="break-all">{f.name}</span>{f.url && <a href={f.url} className="font-semibold text-steel underline" target="_blank" rel="noreferrer">Open</a>}</li>
          ))}</ul>
        ) : <p className="mt-2 text-mut">No files attached.</p>}
      </section>

      <RequestThread supabase={supabase} requestId={r.id} meId={profile.id} customerId={r.customer_id} />

      {["Received", "Reviewing", "Quote sent"].includes(r.status) && (
        <form action={setMyRequestStatus} className="mt-6"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="Withdrawn" /><button className="btn text-mut">Withdraw request</button></form>
      )}
    </div>
  );
}
