import Link from "next/link";
import { FINANCE, requireRole } from "@/lib/auth";
import { fmtDate, money } from "@/lib/format";
import {
  ACCOUNT_TYPES, BILL_STATUSES, REPORT_TYPES, TXN_TYPES, matchesQuery, moneyValue,
  type Account, type FinancialReport, type LedgerTxn, type Vendor, type VendorBill,
} from "@/lib/business";
import Flash from "@/components/Flash";
import { Kpi, KpiRow } from "@/components/ui";
import OfficeFileAttach from "@/components/OfficeFileAttach";
import { ModuleFileLink } from "@/components/CatalogFileLink";
import { isStoredObjectPath } from "@/lib/driveLinks";
import { saveAccount, saveBill, saveReport, saveTransaction, saveVendor } from "./actions";

const TABS = [
  ["accounts", "Chart of accounts"],
  ["ledger", "General ledger"],
  ["bills", "Bills"],
  ["reports", "Financial reports"],
  ["vendors", "Vendors"],
] as const;

export default async function Accounting({ searchParams }: PageProps<"/office/accounting">) {
  const sp = await searchParams;
  const tab = TABS.some(([id]) => id === sp.tab) ? String(sp.tab) : "accounts";
  const q = typeof sp.q === "string" ? sp.q.toLowerCase() : "";
  const type = typeof sp.type === "string" ? sp.type : "";
  const { supabase } = await requireRole(FINANCE);
  const [{ data: accounts }, { data: txns }, { data: bills }, { data: reports }, { data: vendors }, { data: jobs }, { data: people }] = await Promise.all([
    supabase.from("chart_of_accounts").select("*").order("account_number"),
    supabase.from("financial_transactions").select("*").order("txn_date", { ascending: false }).limit(400),
    supabase.from("vendor_bills").select("*").order("bill_date", { ascending: false }).limit(300),
    supabase.from("financial_reports").select("*").order("created_at", { ascending: false }).limit(100),
    supabase.from("vendors").select("*").order("name"),
    supabase.from("jobs").select("id,name").order("name"),
    supabase.from("profiles").select("id,full_name,email,access_state,role").neq("role", "customer").order("full_name"),
  ]);
  const acct = (accounts ?? []) as Account[];
  const ledger = (txns ?? []) as LedgerTxn[];
  const billRows = (bills ?? []) as VendorBill[];
  const reportRows = (reports ?? []) as FinancialReport[];
  const vendorRows = (vendors ?? []) as Vendor[];
  const jobName = (id: string | null) => jobs?.find((j) => j.id === id)?.name ?? "—";
  const vendorName = (id: string | null) => vendorRows.find((v) => v.id === id)?.name ?? "—";
  const accountName = (id: string | null) => {
    const a = acct.find((x) => x.id === id);
    return a ? `${a.account_number ? a.account_number + " · " : ""}${a.name}` : "—";
  };
  const staff = (people ?? []).filter((p) => p.access_state !== "former");
  const shownAccounts = acct.filter((a) => matchesQuery(q, a.name, a.account_number, a.account_type, a.detail_type) && (!type || a.account_type === type));
  const shownLedger = ledger.filter((t) => matchesQuery(q, t.txn_type, t.memo, t.check_number, t.source_id, vendorName(t.vendor_id), jobName(t.project_id)) && (!type || t.txn_type === type));
  const shownBills = billRows.filter((b) => matchesQuery(q, b.invoice_no, b.status, b.memo, vendorName(b.vendor_id), jobName(b.project_id)) && (!type || b.status === type));
  const shownReports = reportRows.filter((r) => matchesQuery(q, r.report_type, r.source_id) && (!type || r.report_type === type));
  const shownVendors = vendorRows.filter((v) => matchesQuery(q, v.name, v.email, v.phone, v.notes));
  const openBills = billRows.filter((b) => b.status === "Open" || b.status === "Partial").reduce((t, b) => t + moneyValue(b.balance), 0);
  const reportPaths = reportRows.map((r) => r.storage_path).filter(isStoredObjectPath);
  const billPaths = billRows.map((b) => b.storage_path).filter(isStoredObjectPath);
  const signed = [...reportPaths, ...billPaths].length
    ? (await supabase.storage.from("finance-docs").createSignedUrls([...reportPaths, ...billPaths], 120)).data ?? []
    : [];
  const fileUrl = (path: string | null) => (path ? signed.find((x) => x.path === path)?.signedUrl : null);

  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Books</p>
      <h1 className="h-page mt-1">Accounting</h1>
      <p className="mt-2 max-w-2xl text-mut">Chart of accounts, general ledger, vendor bills, and report snapshots. QuickBooks Online stays the payroll system of record. This page does not calculate pay.</p>
      <Flash sp={sp} />
      <KpiRow>
        <Kpi label="Accounts" value={String(acct.length)} />
        <Kpi label="Ledger rows" value={String(ledger.length)} />
        <Kpi label="Open bills" value={money(openBills, 0)} tone={openBills ? "bronze" : undefined} />
        <Kpi label="Vendors" value={String(vendorRows.length)} />
        <Kpi label="Report snapshots" value={String(reportRows.length)} />
      </KpiRow>

      <div className="mt-6 flex flex-wrap gap-1 border-b border-line">
        {TABS.map(([id, label]) => (
          <Link key={id} href={`/office/accounting?tab=${id}`} className={`tab ${tab === id ? "tab-on" : ""}`}>{label}</Link>
        ))}
      </div>
      <form className="mt-4 flex flex-wrap items-end gap-2">
        <input type="hidden" name="tab" value={tab} />
        <label className="label w-64">Search<input name="q" defaultValue={q} className="input" placeholder="Name, number, memo, vendor" /></label>
        {tab === "accounts" && <label className="label">Type<select name="type" defaultValue={type} className="input"><option value="">All</option>{ACCOUNT_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>}
        {tab === "ledger" && <label className="label">Type<select name="type" defaultValue={type} className="input"><option value="">All</option>{TXN_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>}
        {tab === "bills" && <label className="label">Status<select name="type" defaultValue={type} className="input"><option value="">All</option>{BILL_STATUSES.map((t) => <option key={t}>{t}</option>)}</select></label>}
        {tab === "reports" && <label className="label">Report<select name="type" defaultValue={type} className="input"><option value="">All</option>{REPORT_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>}
        <button className="btn">Filter</button>
      </form>

      {tab === "accounts" && (
        <>
          <form action={saveAccount} className="card mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <h2 className="h-sec sm:col-span-2 lg:col-span-4">Add an account</h2>
            <label className="label">Number<input name="account_number" className="input" /></label>
            <label className="label lg:col-span-2">Name *<input name="name" required className="input" /></label>
            <label className="label">Type *<select name="account_type" className="input" defaultValue="Expense">{ACCOUNT_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label className="label">Detail type<input name="detail_type" className="input" /></label>
            <label className="label">Source system<input name="source_system" className="input" placeholder="quickbooks" /></label>
            <label className="label">Source id<input name="source_id" className="input" placeholder="QuickBooks account id" /></label>
            <div className="flex items-end"><button className="btn-ink">Save account</button></div>
          </form>
          <div className="mt-4 overflow-x-auto"><table className="tbl min-w-[720px]">
            <thead><tr><th>Number</th><th>Name</th><th>Type</th><th>Detail</th><th>Status</th></tr></thead>
            <tbody>{shownAccounts.map((a) => (
              <tr key={a.id}><td>{a.account_number ?? "—"}</td><td className="font-semibold">{a.name}</td><td>{a.account_type}</td><td>{a.detail_type ?? "—"}</td><td>{a.active ? "Active" : "Inactive"}</td></tr>
            ))}{!shownAccounts.length && <tr><td colSpan={5} className="py-6 text-center text-mut">No accounts match.</td></tr>}</tbody>
          </table></div>
        </>
      )}

      {tab === "ledger" && (
        <>
          <form action={saveTransaction} className="card mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <h2 className="h-sec sm:col-span-2 lg:col-span-4">Add a ledger transaction</h2>
            <p className="text-[15px] text-mut sm:col-span-2 lg:col-span-4">Payroll checks need a two-factor sign-in. Amounts are stored as recorded; nothing here calculates pay.</p>
            <label className="label">Type *<select name="txn_type" className="input" defaultValue="Expense">{TXN_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label className="label">Date *<input type="date" name="txn_date" required className="input" /></label>
            <label className="label">Amount *<input name="amount" required className="input" inputMode="decimal" /></label>
            <label className="label">Check number<input name="check_number" className="input" /></label>
            <label className="label">Account<select name="account_id" className="input"><option value="">None</option>{acct.map((a) => <option key={a.id} value={a.id}>{accountName(a.id)}</option>)}</select></label>
            <label className="label">Vendor<select name="vendor_id" className="input"><option value="">None</option>{vendorRows.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
            <label className="label">Project<select name="project_id" className="input"><option value="">None</option>{(jobs ?? []).map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}</select></label>
            <label className="label">Employee<select name="employee_id" className="input"><option value="">None</option>{staff.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}</select></label>
            <label className="label lg:col-span-2">Memo<input name="memo" className="input" /></label>
            <label className="label">Source system<input name="source_system" className="input" placeholder="quickbooks" /></label>
            <label className="label">Source id<input name="source_id" className="input" /></label>
            <div className="flex items-end"><button className="btn-ink">Save transaction</button></div>
          </form>
          <div className="mt-4 overflow-x-auto"><table className="tbl min-w-[900px]">
            <thead><tr><th>Date</th><th>Type</th><th>Account</th><th>Vendor / project</th><th className="num">Amount</th><th>Memo</th></tr></thead>
            <tbody>{shownLedger.map((t) => (
              <tr key={t.id}><td className="whitespace-nowrap">{fmtDate(t.txn_date)}</td><td>{t.txn_type}</td><td>{accountName(t.account_id)}</td>
                <td>{vendorName(t.vendor_id)} · {jobName(t.project_id)}</td><td className="num">{money(moneyValue(t.amount))}</td><td>{t.memo ?? "—"}</td></tr>
            ))}{!shownLedger.length && <tr><td colSpan={6} className="py-6 text-center text-mut">No transactions match. Payroll checks stay hidden until two-factor sign-in.</td></tr>}</tbody>
          </table></div>
        </>
      )}

      {tab === "bills" && (
        <>
          <form action={saveBill} className="card mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <h2 className="h-sec sm:col-span-2 lg:col-span-4">Add a vendor bill</h2>
            <label className="label">Vendor *<select name="vendor_id" required className="input"><option value="">Choose</option>{vendorRows.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
            <label className="label">Project<select name="project_id" className="input"><option value="">None</option>{(jobs ?? []).map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}</select></label>
            <label className="label">Bill date *<input type="date" name="bill_date" required className="input" /></label>
            <label className="label">Due<input type="date" name="due_date" className="input" /></label>
            <label className="label">Invoice no<input name="invoice_no" className="input" /></label>
            <label className="label">Amount *<input name="amount" required className="input" /></label>
            <label className="label">Balance<input name="balance" className="input" /></label>
            <label className="label">Status<select name="status" className="input" defaultValue="Open">{BILL_STATUSES.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label className="label lg:col-span-2">Memo<input name="memo" className="input" /></label>
            <label className="label">Source system<input name="source_system" className="input" /></label>
            <label className="label">Source id<input name="source_id" className="input" /></label>
            <div className="flex items-end"><button className="btn-ink">Save bill</button></div>
          </form>
          <div className="mt-4 space-y-3">{shownBills.map((b) => (
            <article key={b.id} className="card">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <span><b className="text-ink">{vendorName(b.vendor_id)}</b> <span className="text-[13px] text-mut">{b.invoice_no ?? "No invoice"} · {b.status} · {jobName(b.project_id)}</span></span>
                <span>{money(moneyValue(b.amount))} · balance {money(moneyValue(b.balance))}</span>
              </div>
              <p className="mt-1 text-[13px] text-mut">Billed {fmtDate(b.bill_date)}{b.due_date ? ` · due ${fmtDate(b.due_date)}` : ""}{b.memo ? ` · ${b.memo}` : ""}</p>
              <ModuleFileLink path={b.storage_path} name={b.file_name ?? "bill"} fields={[b.memo, b.notes]} signedUrl={fileUrl(b.storage_path)}
                missing={<OfficeFileAttach bucket="finance-docs" table="vendor_bills" id={b.id} pathPrefix={`bills/${b.id}`} />} />
            </article>
          ))}{!shownBills.length && <p className="text-mut">No bills match.</p>}</div>
        </>
      )}

      {tab === "reports" && (
        <>
          <form action={saveReport} className="card mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <h2 className="h-sec sm:col-span-2 lg:col-span-4">Save a report snapshot</h2>
            <label className="label">Report *<select name="report_type" className="input">{REPORT_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label className="label">Period start<input type="date" name="period_start" className="input" /></label>
            <label className="label">Period end<input type="date" name="period_end" className="input" /></label>
            <label className="label">As of<input type="date" name="as_of" className="input" /></label>
            <label className="label sm:col-span-2 lg:col-span-4">Snapshot JSON<textarea name="snapshot" rows={3} className="input" placeholder='{"net_income":185086.72}' /></label>
            <label className="label">Source system<input name="source_system" className="input" /></label>
            <label className="label">Source id<input name="source_id" className="input" /></label>
            <div className="flex items-end"><button className="btn-ink">Save snapshot</button></div>
          </form>
          <div className="mt-4 space-y-3">{shownReports.map((r) => (
            <article key={r.id} className="card">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <b className="text-ink">{r.report_type}</b>
                <span className="text-[13px] text-mut">{r.as_of ? `As of ${fmtDate(r.as_of)}` : `${fmtDate(r.period_start)} – ${fmtDate(r.period_end)}`}</span>
              </div>
              <pre className="mt-2 overflow-x-auto text-[13px] text-mut">{JSON.stringify(r.snapshot, null, 2)}</pre>
              <ModuleFileLink path={r.storage_path} name={r.file_name ?? "report"} fields={[r.notes, r.memo, r.description]} signedUrl={fileUrl(r.storage_path)}
                missing={<OfficeFileAttach bucket="finance-docs" table="financial_reports" id={r.id} pathPrefix={`reports/${r.id}`} />} />
            </article>
          ))}{!shownReports.length && <p className="text-mut">No report snapshots match.</p>}</div>
        </>
      )}

      {tab === "vendors" && (
        <>
          <form action={saveVendor} className="card mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <h2 className="h-sec sm:col-span-2 lg:col-span-4">Add a vendor</h2>
            <label className="label lg:col-span-2">Name *<input name="name" required className="input" /></label>
            <label className="label">Email<input name="email" type="email" className="input" /></label>
            <label className="label">Phone<input name="phone" className="input" /></label>
            <label className="label lg:col-span-2">Notes<input name="notes" className="input" /></label>
            <label className="label">Source system<input name="source_system" className="input" placeholder="quickbooks" /></label>
            <label className="label">Source id<input name="source_id" className="input" /></label>
            <div className="flex items-end"><button className="btn-ink">Save vendor</button></div>
          </form>
          <div className="mt-4 overflow-x-auto"><table className="tbl min-w-[640px]">
            <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Status</th></tr></thead>
            <tbody>{shownVendors.map((v) => (
              <tr key={v.id}><td className="font-semibold">{v.name}</td><td>{v.email ?? "—"}</td><td>{v.phone ?? "—"}</td><td>{v.active ? "Active" : "Inactive"}</td></tr>
            ))}{!shownVendors.length && <tr><td colSpan={4} className="py-6 text-center text-mut">No vendors match.</td></tr>}</tbody>
          </table></div>
        </>
      )}
    </div>
  );
}
