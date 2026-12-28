import Link from "next/link";
import { FINANCE, requireRole } from "@/lib/auth";
import { fmtDate, money } from "@/lib/format";
import { PAYMENT_KINDS, PAYMENT_METHODS, matchesQuery, moneyValue, type Payment, type Vendor } from "@/lib/business";
import Flash from "@/components/Flash";
import { Kpi, KpiRow } from "@/components/ui";
import OfficeFileAttach from "@/components/OfficeFileAttach";
import { ModuleFileLink } from "@/components/CatalogFileLink";
import { isStoredObjectPath } from "@/lib/driveLinks";
import PayrollMfa from "../payroll/PayrollMfa";
import { savePayment } from "./actions";
import RingStat from "@/components/RingStat";

const TABS = [
  ["vendors", "Vendor payments"],
  ["employees", "Employee payments"],
  ["receipts", "Receipts"],
  ["history", "Transaction history"],
] as const;

export default async function Payments({ searchParams }: PageProps<"/office/payments">) {
  const sp = await searchParams;
  const tab = TABS.some(([id]) => id === sp.tab) ? String(sp.tab) : "vendors";
  const q = typeof sp.q === "string" ? sp.q.toLowerCase() : "";
  const { supabase } = await requireRole(FINANCE);
  const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const aal2 = assurance.data?.currentLevel === "aal2";
  if (tab === "employees" && !aal2) {
    return (
      <div>
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Books</p>
        <h1 className="h-page mt-1">Payments</h1>
        <p className="mt-2 max-w-2xl text-mut">Employee payments are compensation records. QuickBooks Online Payroll remains the system of record. This page does not calculate pay.</p>
        <Flash sp={sp} />
        <div className="mt-6 flex flex-wrap gap-1 border-b border-line">
          {TABS.map(([id, label]) => (
            <Link key={id} href={`/office/payments?tab=${id}`} className={`tab ${tab === id ? "tab-on" : ""}`}>{label}</Link>
          ))}
        </div>
        <PayrollMfa />
      </div>
    );
  }

  const [{ data: rows }, { data: vendors }, { data: jobs }, { data: people }] = await Promise.all([
    supabase.from("payments").select("*").order("paid_on", { ascending: false }).limit(400),
    supabase.from("vendors").select("id,name,email,phone,notes,active").order("name"),
    supabase.from("jobs").select("id,name").order("name"),
    supabase.from("profiles").select("id,full_name,email,access_state,role").neq("role", "customer").order("full_name"),
  ]);
  const payments = (rows ?? []) as Payment[];
  const vendorRows = (vendors ?? []) as Vendor[];
  const vendorName = (id: string | null) => vendorRows.find((v) => v.id === id)?.name ?? "—";
  const jobName = (id: string | null) => jobs?.find((j) => j.id === id)?.name ?? "—";
  const person = (id: string | null) => { const p = people?.find((x) => x.id === id); return p?.full_name || p?.email || "—"; };
  const staff = (people ?? []).filter((p) => p.access_state !== "former");
  const filtered = payments.filter((p) => {
    if (tab === "vendors" && p.payment_kind !== "Vendor payment") return false;
    if (tab === "employees" && p.payment_kind !== "Employee payment") return false;
    if (tab === "receipts" && p.payment_kind !== "Receipt") return false;
    return matchesQuery(q, p.payment_kind, p.method, p.reference, p.memo, vendorName(p.vendor_id), person(p.employee_id), jobName(p.project_id));
  });
  const out = payments.filter((p) => p.direction === "Out").reduce((t, p) => t + moneyValue(p.amount), 0);
  const inn = payments.filter((p) => p.direction === "In").reduce((t, p) => t + moneyValue(p.amount), 0);
  const paths = filtered.map((p) => p.storage_path).filter(isStoredObjectPath);
  const signed = paths.length ? (await supabase.storage.from("finance-docs").createSignedUrls(paths, 120)).data ?? [] : [];
  const fileUrl = (path: string | null) => (path ? signed.find((x) => x.path === path)?.signedUrl : null);
  const defaultKind = tab === "employees" ? "Employee payment" : tab === "receipts" ? "Receipt" : "Vendor payment";

  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Books</p>
      <h1 className="h-page mt-1">Payments</h1>
      <p className="mt-2 max-w-2xl text-mut">Vendor payments, employee payments, receipts, and the searchable history. Links to vendors, employees, and projects stay on each row. QuickBooks Online Payroll remains the payroll record.</p>
      <Flash sp={sp} />
      <div className="mt-5 grid gap-3 md:grid-cols-2">
        <RingStat label="Stored payments" value={String(payments.length)} hint="From stored payment rows" pct={null} />
        <RingStat label="Shown in this tab" value={String(filtered.length)} hint="After the current filter" pct={payments.length ? filtered.length / payments.length : null} />
      </div>
      <KpiRow>
        <Kpi label="Payments" value={String(payments.length)} />
        <Kpi label="Money out" value={payments.length ? money(out, 0) : "Not entered"} />
        <Kpi label="Receipts in" value={payments.length ? money(inn, 0) : "Not entered"} />
        <Kpi label="Vendor payments" value={String(payments.filter((p) => p.payment_kind === "Vendor payment").length)} />
        <Kpi label="Employee payments" value={aal2 ? String(payments.filter((p) => p.payment_kind === "Employee payment").length) : "2FA"} />
      </KpiRow>
      <div className="mt-6 flex flex-wrap gap-1 border-b border-line">
        {TABS.map(([id, label]) => (
          <Link key={id} href={`/office/payments?tab=${id}`} className={`tab ${tab === id ? "tab-on" : ""}`}>{label}</Link>
        ))}
      </div>
      <form className="mt-4 flex flex-wrap items-end gap-2">
        <input type="hidden" name="tab" value={tab} />
        <label className="label w-72">Search<input name="q" defaultValue={q} className="input" placeholder="Vendor, employee, project, reference" /></label>
        <button className="btn">Search</button>
      </form>

      {tab !== "history" && (
        <form action={savePayment} className="card mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <h2 className="h-sec sm:col-span-2 lg:col-span-4">Record a {defaultKind.toLowerCase()}</h2>
          <input type="hidden" name="payment_kind" value={defaultKind} />
          <label className="label">Date *<input type="date" name="paid_on" required className="input" /></label>
          <label className="label">Amount *<input name="amount" required className="input" /></label>
          <label className="label">Method<select name="method" className="input" defaultValue="Check">{PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}</select></label>
          <label className="label">Reference<input name="reference" className="input" placeholder="Check no, ACH id" /></label>
          {tab !== "employees" && <label className="label">Vendor<select name="vendor_id" className="input" required={tab === "vendors"}><option value="">None</option>{vendorRows.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>}
          {tab === "employees" && <label className="label">Employee *<select name="employee_id" required className="input"><option value="">Choose</option>{staff.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}</select></label>}
          <label className="label">Project<select name="project_id" className="input"><option value="">None</option>{(jobs ?? []).map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}</select></label>
          <label className="label lg:col-span-2">Memo<input name="memo" className="input" /></label>
          <label className="label">Source system<input name="source_system" className="input" placeholder="quickbooks" /></label>
          <label className="label">Source id<input name="source_id" className="input" /></label>
          <div className="flex items-end"><button className="btn-ink">Save payment</button></div>
        </form>
      )}

      {tab === "history" && (
        <form action={savePayment} className="card mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <h2 className="h-sec sm:col-span-2 lg:col-span-4">Record any payment</h2>
          <label className="label">Kind *<select name="payment_kind" className="input">{PAYMENT_KINDS.map((k) => <option key={k}>{k}</option>)}</select></label>
          <label className="label">Direction<select name="direction" className="input" defaultValue="Out"><option>Out</option><option>In</option></select></label>
          <label className="label">Date *<input type="date" name="paid_on" required className="input" /></label>
          <label className="label">Amount *<input name="amount" required className="input" /></label>
          <label className="label">Vendor<select name="vendor_id" className="input"><option value="">None</option>{vendorRows.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
          <label className="label">Employee<select name="employee_id" className="input"><option value="">None</option>{staff.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}</select></label>
          <label className="label">Project<select name="project_id" className="input"><option value="">None</option>{(jobs ?? []).map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}</select></label>
          <label className="label">Method<select name="method" className="input">{PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}</select></label>
          <div className="flex items-end"><button className="btn-ink">Save payment</button></div>
        </form>
      )}

      <div className="mt-4 space-y-3">{filtered.map((p) => (
        <article key={p.id} className="card">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <span><b className="text-ink">{p.payment_kind}</b> <span className="text-[13px] text-mut">{fmtDate(p.paid_on)} · {p.method}{p.reference ? ` · ${p.reference}` : ""}</span></span>
            <span>{p.direction === "In" ? "+" : "−"}{money(moneyValue(p.amount))}</span>
          </div>
          <p className="mt-1 text-[15px]">{vendorName(p.vendor_id)} · {person(p.employee_id)} · {jobName(p.project_id)}{p.memo ? ` · ${p.memo}` : ""}</p>
          <ModuleFileLink path={p.storage_path} name={p.file_name ?? "receipt"} fields={[p.memo, p.notes]} signedUrl={fileUrl(p.storage_path)}
            missing={<OfficeFileAttach bucket="finance-docs" table="payments" id={p.id} pathPrefix={`payments/${p.id}`} />} />
        </article>
      ))}{!filtered.length && <p className="text-mut">No payments match.</p>}</div>
    </div>
  );
}
