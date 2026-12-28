import { ADMIN, requireRole } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import Flash from "@/components/Flash";
import PayrollDesk from "./PayrollDesk";
import PayrollMfa from "./PayrollMfa";
import { approvePayrollBatch, publishPayrollBatch, withdrawPayrollDocument } from "./actions";

type Batch = {
  id: string; doc_type: string; status: string; pay_date: string | null; tax_year: number | null;
  pay_period_start: string | null; pay_period_end: string | null;
};
type Doc = {
  id: string; batch_id: string; employee_id: string | null; doc_type: string; status: string;
  match_status: string; original_filename: string | null; storage_path: string;
};

export default async function Payroll({ searchParams }: PageProps<"/office/payroll">) {
  const sp = await searchParams;
  const { supabase, profile } = await requireRole(["admin"]);
  const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const aal2 = assurance.data?.currentLevel === "aal2";
  if (!aal2) {
    return (
      <div>
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Books</p>
        <h1 className="h-page mt-1">Payroll documents</h1>
        <p className="mt-2 max-w-2xl text-mut">QuickBooks Online Payroll is the system of record. Rosenex publishes the PDFs QuickBooks produces. It does not calculate pay.</p>
        <Flash sp={sp} />
        {assurance.error && <p className="mt-4 font-semibold text-bronze">{assurance.error.message}</p>}
        <PayrollMfa />
      </div>
    );
  }

  const [{ data: batches, error: batchError }, { data: docs }, { data: people }] = await Promise.all([
    supabase.from("payroll_import_batches").select("id, doc_type, status, pay_date, tax_year, pay_period_start, pay_period_end").order("created_at", { ascending: false }).limit(40),
    supabase.from("payroll_documents").select("id, batch_id, employee_id, doc_type, status, match_status, original_filename, storage_path").order("created_at", { ascending: false }).limit(200),
    supabase.from("profiles").select("id, full_name, email, worker_class, role, active").neq("role", "customer").eq("active", true).order("full_name"),
  ]);
  const names = new Map((people ?? []).map((p) => [p.id, p.full_name || p.email || "Person"]));
  const list = (docs ?? []) as Doc[];
  const paths = list.map((d) => d.storage_path);
  const signed = paths.length ? (await supabase.storage.from("payroll-docs").createSignedUrls(paths, 60)).data ?? [] : [];
  const url = (path: string) => signed.find((x) => x.path === path)?.signedUrl;
  const canPublish = ADMIN.includes(profile.role);

  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Books</p>
      <h1 className="h-page mt-1">Payroll documents</h1>
      <p className="mt-2 max-w-2xl text-mut">QuickBooks Online Payroll is the system of record. Upload its PDFs, match each file to the person, then have the CEO approve and publish the batch. A W-2 file cannot be published to someone on file as a contractor, and a 1099 cannot be published to a W-2 employee.</p>
      <Flash sp={sp} />
      {batchError && <p className="mt-4 font-semibold text-bronze">{batchError.message}</p>}
      <PayrollDesk people={(people ?? []).map((p) => ({ id: p.id, label: p.full_name || p.email || "Person", worker_class: p.worker_class ?? "w2" }))} />
      <div className="mt-8 space-y-4">
        {((batches ?? []) as Batch[]).map((b) => {
          const rows = list.filter((d) => d.batch_id === b.id);
          const when = b.doc_type === "Pay stub"
            ? `${fmtDate(b.pay_period_start)} – ${fmtDate(b.pay_period_end)} · paid ${fmtDate(b.pay_date)}`
            : `Tax year ${b.tax_year ?? ""}`;
          return (
            <section key={b.id} className="card">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h2 className="h-sec">{b.doc_type}</h2>
                <span className="text-[13px] text-mut">{b.status} · {when}</span>
              </div>
              <ul className="mt-3 divide-y divide-line">
                {rows.map((d) => {
                  const href = url(d.storage_path);
                  return (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                    <span>{names.get(d.employee_id ?? "") ?? "Unmatched"} · {d.doc_type} · {d.status}{d.original_filename ? ` · ${d.original_filename}` : ""}</span>
                    <span className="flex flex-wrap gap-2">
                      {href && <a className="btn min-h-9" href={href} target="_blank" rel="noreferrer">Open</a>}
                      {canPublish && d.status !== "Withdrawn" && (
                        <form action={withdrawPayrollDocument} className="flex gap-2">
                          <input type="hidden" name="id" value={d.id} />
                          <input name="reason" required minLength={3} placeholder="Reason" className="input min-h-9" />
                          <button className="btn min-h-9">Withdraw</button>
                        </form>
                      )}
                    </span>
                  </li>
                  );
                })}
                {!rows.length && <li className="py-2 text-mut">No files in this batch yet.</li>}
              </ul>
              <div className="mt-4 flex flex-wrap gap-2">
                {b.status === "Review" && <form action={approvePayrollBatch}><input type="hidden" name="id" value={b.id} /><button className="btn-ink">Finance approves</button></form>}
                {b.status === "Finance approved" && canPublish && <form action={publishPayrollBatch}><input type="hidden" name="id" value={b.id} /><button className="btn-bronze">Administrator publishes</button></form>}
              </div>
            </section>
          );
        })}
        {!batches?.length && !batchError && <p className="text-mut">No payroll batches yet.</p>}
      </div>
    </div>
  );
}
