import { OFFICE, requireRole } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { daysLeft, expiryLabel, type CompanyDoc } from "@/lib/compliance";
import Flash from "@/components/Flash";
import { Kpi, KpiRow } from "@/components/ui";
import DocForm from "./DocForm";
import { deleteDoc, runReminders } from "./actions";

export default async function Compliance({ searchParams }: PageProps<"/office/compliance">) {
  const sp = await searchParams;
  const { supabase } = await requireRole(OFFICE);
  const [{ data }, { data: people }] = await Promise.all([
    supabase.from("company_documents").select("*").order("expires_on", { ascending: true, nullsFirst: false }),
    supabase.from("profiles").select("id,full_name,email").neq("role", "customer").eq("active", true).order("full_name"),
  ]);
  const docs = (data ?? []) as CompanyDoc[];
  const paths = docs.filter((d) => d.path).map((d) => d.path!);
  const signed = paths.length ? (await supabase.storage.from("company-docs").createSignedUrls(paths, 3600)).data ?? [] : [];
  const url = (p: string | null) => (p ? signed.find((x) => x.path === p)?.signedUrl ?? null : null);
  const person = (id: string | null) => { if (!id) return "Company"; const p = people?.find((x) => x.id === id); return p?.full_name || p?.email || "Former staff"; };
  const list = people?.map((p) => ({ id: p.id, label: p.full_name || p.email })) ?? [];
  const left = docs.map((d) => daysLeft(d.expires_on));
  const expired = left.filter((d) => d != null && d < 0).length;
  const soon = left.filter((d) => d != null && d >= 0 && d <= 30).length;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="h-page">Compliance</h1><p className="text-mut">Licenses, insurance, bonds, DIR registration and crew certifications. Reminders go out 60, 30 and 7 days before expiry.</p></div>
        <form action={runReminders}><button className="btn">Send due reminders now</button></form>
      </div>
      <Flash sp={sp} />
      <KpiRow>
        <Kpi label="Documents" value={String(docs.length)} />
        <Kpi label="Expired" value={String(expired)} tone={expired ? "acc" : undefined} />
        <Kpi label="Expiring in 30 days" value={String(soon)} tone={soon ? "acc" : undefined} />
        <Kpi label="Crew certifications" value={String(docs.filter((d) => d.holder_id).length)} />
        <Kpi label="Company documents" value={String(docs.filter((d) => !d.holder_id).length)} />
        <Kpi label="Missing a file" value={String(docs.filter((d) => !d.path).length)} />
      </KpiRow>
      <details className="card mt-6" open={!docs.length}>
        <summary className="cursor-pointer font-semibold text-navy">Add a document</summary>
        <div className="mt-4"><DocForm people={list} /></div>
      </details>
      <div className="mt-6 space-y-3">{docs.map((d, i) => { const e = expiryLabel(left[i]); return (
        <details key={d.id} className="card">
          <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-3">
            <span><b className="text-navy">{d.name}</b> <span className="text-[13px] text-mut">{d.category} · {person(d.holder_id)}{d.number ? ` · #${d.number}` : ""}</span></span>
            <span className={e.tone}>{e.text}{d.expires_on ? ` · ${fmtDate(d.expires_on)}` : ""}</span>
          </summary>
          <div className="mt-4 flex flex-wrap gap-3 text-[15px]">
            {url(d.path) ? <a href={url(d.path)!} target="_blank" rel="noreferrer" className="font-semibold text-steel underline">Open {d.file_name}</a> : <span className="text-mut">No file attached</span>}
            {d.issuer && <span>Issuer: {d.issuer}</span>}{d.issued_on && <span>Issued {fmtDate(d.issued_on)}</span>}
          </div>
          <div className="mt-4"><DocForm people={list} doc={d} /></div>
          <form action={deleteDoc} className="mt-3 flex items-center gap-2"><input type="hidden" name="id" value={d.id} /><label className="text-[13px]"><input type="checkbox" required className="mr-1" />Confirm</label><button className="btn min-h-9">Delete document</button></form>
        </details>); })}
        {!docs.length && <p className="text-mut">No documents yet. Start with your CSLB license, DIR registration, general liability and workers&apos; comp certificates.</p>}
      </div>
    </div>
  );
}
