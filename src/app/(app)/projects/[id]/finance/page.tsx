import Link from "next/link";
import { notFound } from "next/navigation";
import { FINANCE, requireRole } from "@/lib/auth";
import { fmtDate, money } from "@/lib/format";
import { serverNow, workedMs, type Entry } from "@/lib/time";
import { COST_CATEGORIES, n, type ChangeOrder, type JobCost, type PayApp, type PayAppLine, type SovItem } from "@/lib/finance";
import type { Project } from "@/lib/projects";
import StatusPill from "@/components/StatusPill";
import Flash from "@/components/Flash";
import { Kpi, KpiRow } from "@/components/ui";
import { addChangeOrder, addJobCost, addSovItem, changeOrderAction, createPayApp, deleteJobCost, saveContract, saveSovItem } from "./actions";

export default async function ProjectFinance({ params, searchParams }: PageProps<"/projects/[id]/finance">) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase } = await requireRole(FINANCE);
  const { data } = await supabase.from("jobs").select("id,name,job_no,client,location,description,status,active,pm_id,super_id,start_date,end_date,prevailing_wage,bid_id,created_at,updated_at").eq("id", id).maybeSingle();
  if (!data) notFound();
  const contract = await supabase.rpc("job_contract_fields", { pid: id });
  const moneyRow = Array.isArray(contract.data) ? contract.data[0] : contract.data;
  const p = { ...(data as Project), contract_value: moneyRow?.contract_value ?? null, budget: moneyRow?.budget ?? null };
  const [{ data: sov }, { data: cos }, { data: apps }, { data: costs }, { data: time }] = await Promise.all([
    supabase.from("sov_items").select("*").eq("project_id", id).order("line_no"),
    supabase.from("change_orders").select("*").eq("project_id", id).order("co_no"),
    supabase.from("pay_apps").select("*").eq("project_id", id).order("app_no"),
    supabase.from("job_costs").select("*").eq("project_id", id).order("cost_date", { ascending: false }),
    supabase.from("time_entries_effective").select("*").eq("job_id", id),
  ]);
  const sovList = (sov ?? []) as SovItem[];
  const coList = (cos ?? []) as ChangeOrder[];
  const appList = (apps ?? []) as PayApp[];
  const costList = (costs ?? []) as JobCost[];
  const appIds = appList.map((a) => a.id);
  const { data: lines } = appIds.length ? await supabase.from("pay_app_lines").select("*").in("pay_app_id", appIds) : { data: [] };
  const lineList = (lines ?? []) as PayAppLine[];

  const original = n(p.contract_value);
  const approvedCO = coList.filter((c) => c.status === "Approved").reduce((t, c) => t + n(c.amount), 0);
  const pendingCO = coList.filter((c) => c.status === "Pending").reduce((t, c) => t + n(c.amount), 0);
  const revised = original + approvedCO;
  const sovTotal = sovList.reduce((t, x) => t + n(x.scheduled_value), 0);
  const billedWork = lineList.reduce((t, l) => t + n(l.this_period), 0);
  const lastApp = appList.filter((a) => a.status !== "Draft").at(-1);
  const stored = lastApp ? lineList.filter((l) => l.pay_app_id === lastApp.id).reduce((t, l) => t + n(l.stored_materials), 0) : 0;
  const billedToDate = appList.filter((a) => a.status !== "Draft").reduce((t, a) => t + n(a.amount_due), 0);
  const retentionHeld = lastApp ? Math.round((billedWork + stored) * n(lastApp.retention_pct)) / 100 : 0;
  const paid = appList.reduce((t, a) => t + n(a.paid_amount), 0);
  const costTotal = costList.reduce((t, c) => t + n(c.amount), 0);
  const laborHours = ((time ?? []) as Entry[]).reduce((t, e) => t + workedMs(e, serverNow()), 0) / 36e5;
  const byCat = COST_CATEGORIES.map((c) => [c, costList.filter((x) => x.category === c).reduce((t, x) => t + n(x.amount), 0)] as const).filter(([, v]) => v);
  const billedByLine = (sid: string) => lineList.filter((l) => l.sov_item_id === sid).reduce((t, l) => t + n(l.this_period), 0);
  const hasDraft = appList.some((a) => a.status === "Draft");
  const pct = revised ? (billedWork / revised) * 100 : 0;
  const margin = billedWork ? ((billedWork - costTotal) / billedWork) * 100 : null;

  return (
    <div>
      <Link href={`/projects/${p.id}`} className="text-sm font-semibold text-bronze-deep">← {p.name}</Link>
      <h1 className="h-page mt-2">Finance · {p.name}</h1>
      <p className="text-mut">{[p.job_no, p.client].filter(Boolean).join(" · ") || "Add a job number and client on the project overview"}</p>
      <Flash sp={sp} />
      <KpiRow>
        <Kpi label="Revised contract" value={money(revised, 0)} />
        <Kpi label="Approved change orders" value={money(approvedCO, 0)} />
        <Kpi label={`Work billed (${pct.toFixed(0)}%)`} value={money(billedWork, 0)} />
        <Kpi label="Retention held" value={money(retentionHeld, 0)} />
        <Kpi label="Paid to date" value={money(paid, 0)} tone="ok" />
        <Kpi label={margin == null ? "Job cost to date" : `Job cost (margin ${margin.toFixed(0)}%)`} value={money(costTotal, 0)} tone={margin != null && margin < 10 ? "bronze" : undefined} />
      </KpiRow>
      <p className="mt-2 text-[13px] text-mut">Open receivable {money(billedToDate - paid, 0)} · Pending change orders {money(pendingCO, 0)} · Labor {laborHours.toFixed(1)} h from the time clock{n(p.budget) ? ` · Budget ${money(n(p.budget), 0)} (${((costTotal / n(p.budget)) * 100).toFixed(0)}% used)` : ""}</p>

      <section className="card mt-6">
        <h2 className="h-sec">Contract</h2>
        <form action={saveContract} className="mt-3 flex flex-wrap items-end gap-3">
          <input type="hidden" name="project_id" value={p.id} />
          <label className="label">Original contract ($)<input name="contract_value" defaultValue={p.contract_value ?? ""} inputMode="decimal" className="input" /></label>
          <label className="label">Cost budget ($)<input name="budget" defaultValue={p.budget ?? ""} inputMode="decimal" className="input" /></label>
          <button className="btn">Save</button>
        </form>
      </section>

      <section className="mt-8" id="sov">
        <h2 className="h-sec">Schedule of values</h2>
        {sovList.length > 0 && Math.abs(sovTotal - original) > 0.5 && <p className="mt-1 font-semibold text-bronze">Schedule total {money(sovTotal)} doesn&apos;t match the original contract {money(original)}.</p>}
        <div className="mt-3 overflow-x-auto"><table className="tbl min-w-[760px]">
          <thead><tr><th className="w-14">Line</th><th>Description</th><th className="num">Scheduled value</th><th className="num">Billed</th><th className="num">% </th><th /></tr></thead>
          <tbody>{sovList.map((x) => { const b = billedByLine(x.id); return (
            <tr key={x.id}><td colSpan={6} className="p-0">
              <form action={saveSovItem} className="grid grid-cols-[56px_1fr_160px_130px_60px_auto] items-center gap-2 px-3 py-1.5">
                <input type="hidden" name="project_id" value={p.id} /><input type="hidden" name="id" value={x.id} />
                <span className="num">{x.line_no}</span>
                <input name="description" defaultValue={x.description} className="input" />
                <input name="scheduled_value" defaultValue={x.scheduled_value} inputMode="decimal" className="input text-right" />
                <span className="num">{money(b)}</span><span className="num">{n(x.scheduled_value) ? ((b / n(x.scheduled_value)) * 100).toFixed(0) : 0}%</span>
                <span className="flex gap-1"><button name="op" value="save" className="btn min-h-9">Save</button>{b === 0 && <button name="op" value="delete" className="btn min-h-9">Delete</button>}</span>
              </form></td></tr>); })}
            <tr><td colSpan={2} className="font-semibold">Total</td><td className="num font-bold">{money(sovTotal)}</td><td className="num font-bold">{money(sovList.reduce((t, x) => t + billedByLine(x.id), 0))}</td><td colSpan={2} /></tr>
          </tbody></table></div>
        <form action={addSovItem} className="mt-3 flex flex-wrap items-end gap-3">
          <input type="hidden" name="project_id" value={p.id} />
          <label className="label min-w-[260px] flex-1">New line description<input name="description" maxLength={300} className="input" placeholder="e.g. Mobilization, AC grind and overlay 2 in., Striping" /></label>
          <label className="label">Scheduled value ($)<input name="scheduled_value" inputMode="decimal" className="input" /></label>
          <button className="btn-ink">Add line</button>
        </form>
      </section>

      <section className="mt-10" id="cos">
        <h2 className="h-sec">Change orders</h2>
        <div className="mt-3 overflow-x-auto"><table className="tbl min-w-[760px]">
          <thead><tr><th className="w-14">CO</th><th>Title</th><th className="num">Amount</th><th className="num">Days</th><th>Status</th><th /></tr></thead>
          <tbody>{coList.map((c) => (
            <tr key={c.id}><td className="num">{c.co_no}</td><td><b>{c.title}</b>{c.description && <span className="block text-[13px] text-mut">{c.description}</span>}</td>
              <td className="num">{money(n(c.amount))}</td><td className="num">{c.days_added || "—"}</td>
              <td><StatusPill status={c.status} />{c.approval_id && <Link href={`/approvals/${c.approval_id}`} className="ml-2 text-[13px] text-bronze-deep underline">approval</Link>}</td>
              <td>{["Draft", "Rejected"].includes(c.status) && (
                <form action={changeOrderAction} className="flex gap-1"><input type="hidden" name="project_id" value={p.id} /><input type="hidden" name="id" value={c.id} />
                  <button name="op" value="submit" className="btn-bronze min-h-9">{c.status === "Rejected" ? "Resubmit" : "Submit for approval"}</button>
                  <button name="op" value="delete" className="btn min-h-9">Delete</button></form>)}</td></tr>
          ))}{!coList.length && <tr><td colSpan={6} className="py-4 text-center text-mut">No change orders.</td></tr>}</tbody></table></div>
        <form action={addChangeOrder} className="mt-3 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_100px_2fr_auto]">
          <input type="hidden" name="project_id" value={p.id} />
          <label className="label">Title<input name="title" maxLength={200} className="input" placeholder="e.g. Added ADA ramp at Bldg C" /></label>
          <label className="label">Amount ($, minus for deduct)<input name="amount" inputMode="decimal" className="input" /></label>
          <label className="label">Days<input name="days_added" inputMode="numeric" className="input" defaultValue="0" /></label>
          <label className="label">Description<input name="description" maxLength={2000} className="input" /></label>
          <button className="btn-ink">Draft change order</button>
        </form>
        <p className="mt-2 text-[13px] text-mut">Change orders go to an executive through Approvals. Once approved they raise the contract and can be billed.</p>
      </section>

      <section className="mt-10" id="payapps">
        <h2 className="h-sec">Pay applications</h2>
        <div className="mt-3 overflow-x-auto"><table className="tbl min-w-[760px]">
          <thead><tr><th>No.</th><th>Period to</th><th>Status</th><th className="num">Amount due</th><th className="num">Paid</th><th>Paid on</th></tr></thead>
          <tbody>{appList.map((a) => (
            <tr key={a.id}><td><Link href={`/projects/${p.id}/finance/pay-apps/${a.id}`} className="font-semibold text-bronze-deep underline">#{a.app_no}</Link></td><td>{fmtDate(a.period_to)}</td>
              <td><StatusPill status={a.status} /></td><td className="num">{a.amount_due != null ? money(n(a.amount_due)) : "—"}</td>
              <td className="num">{a.paid_amount != null ? money(n(a.paid_amount)) : "—"}</td><td>{fmtDate(a.paid_at)}</td></tr>
          ))}{!appList.length && <tr><td colSpan={6} className="py-4 text-center text-mut">No pay applications yet.</td></tr>}</tbody></table></div>
        {!hasDraft && (
          <form action={createPayApp} className="mt-3 flex flex-wrap items-end gap-3">
            <input type="hidden" name="project_id" value={p.id} />
            <label className="label">Period to<input type="date" name="period_to" className="input" defaultValue={new Date().toISOString().slice(0, 10)} /></label>
            <label className="label">Retention %<input name="retention_pct" className="input w-24" defaultValue={appList.at(-1)?.retention_pct ?? 5} inputMode="decimal" /></label>
            <button className="btn-ink" disabled={!sovList.length}>Start pay application #{(appList.at(-1)?.app_no ?? 0) + 1}</button>
            {!sovList.length && <span className="text-[13px] text-mut">Add the schedule of values first.</span>}
          </form>
        )}
        <p className="mt-2 text-[13px] text-mut">California public works: retention is usually capped at 5% (Public Contract Code 7201). Check your contract.</p>
      </section>

      <section className="mt-10" id="costs">
        <h2 className="h-sec">Job costs</h2>
        {byCat.length > 0 && <p className="mt-1 text-[15px]">{byCat.map(([c, v]) => `${c} ${money(v, 0)}`).join(" · ")}</p>}
        <form action={addJobCost} className="mt-3 grid items-end gap-3 sm:grid-cols-3 lg:grid-cols-[150px_150px_1fr_1fr_120px_140px_auto]">
          <input type="hidden" name="project_id" value={p.id} />
          <label className="label">Date<input type="date" name="cost_date" className="input" defaultValue={new Date().toISOString().slice(0, 10)} /></label>
          <label className="label">Category<select name="category" className="input">{COST_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="label">Vendor<input name="vendor" maxLength={200} className="input" placeholder="e.g. Vulcan Materials" /></label>
          <label className="label">Description<input name="description" maxLength={500} className="input" placeholder="e.g. 42 tons PG 64-10 AC" /></label>
          <label className="label">Invoice #<input name="invoice_no" maxLength={60} className="input" /></label>
          <label className="label">Amount ($)<input name="amount" inputMode="decimal" className="input" /></label>
          <button className="btn-ink">Add cost</button>
        </form>
        <div className="mt-3 overflow-x-auto"><table className="tbl min-w-[760px]">
          <thead><tr><th>Date</th><th>Category</th><th>Vendor</th><th>Description</th><th>Invoice</th><th className="num">Amount</th><th /></tr></thead>
          <tbody>{costList.map((c) => (
            <tr key={c.id}><td className="whitespace-nowrap">{fmtDate(c.cost_date)}</td><td>{c.category}</td><td>{c.vendor ?? "—"}</td><td>{c.description ?? ""}</td><td>{c.invoice_no ?? ""}</td><td className="num">{money(n(c.amount))}</td>
              <td><form action={deleteJobCost}><input type="hidden" name="project_id" value={p.id} /><input type="hidden" name="id" value={c.id} /><button className="text-[13px] text-mut underline">Delete</button></form></td></tr>
          ))}{!costList.length && <tr><td colSpan={7} className="py-4 text-center text-mut">No costs recorded.</td></tr>}</tbody></table></div>
      </section>
    </div>
  );
}
