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
import { RecordBoard, RecordCard } from "@/components/RecordBoard";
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
        <RecordBoard empty="No schedule of values lines yet.">
          {sovList.map((x) => { const b = billedByLine(x.id); return (
            <RecordCard key={x.id} title={`Line ${x.line_no}`} meta={`Billed ${money(b)} · ${n(x.scheduled_value) ? ((b / n(x.scheduled_value)) * 100).toFixed(0) : 0}%`} aside={money(n(x.scheduled_value))}>
              <form action={saveSovItem} className="grid gap-2 sm:grid-cols-[1fr_160px_auto]">
                <input type="hidden" name="project_id" value={p.id} /><input type="hidden" name="id" value={x.id} />
                <input name="description" defaultValue={x.description} className="input" />
                <input name="scheduled_value" defaultValue={x.scheduled_value} inputMode="decimal" className="input text-right" />
                <span className="flex gap-1"><button name="op" value="save" className="btn min-h-9">Save</button>{b === 0 && <button name="op" value="delete" className="btn min-h-9">Delete</button>}</span>
              </form>
            </RecordCard>
          ); })}
        </RecordBoard>
        {sovList.length > 0 && <p className="mt-3 text-[15px] font-semibold">Schedule total {money(sovTotal)} · billed {money(sovList.reduce((t, x) => t + billedByLine(x.id), 0))}</p>}
        <form action={addSovItem} className="mt-3 flex flex-wrap items-end gap-3">
          <input type="hidden" name="project_id" value={p.id} />
          <label className="label min-w-[260px] flex-1">New line description<input name="description" maxLength={300} className="input" placeholder="e.g. Mobilization, AC grind and overlay 2 in., Striping" /></label>
          <label className="label">Scheduled value ($)<input name="scheduled_value" inputMode="decimal" className="input" /></label>
          <button className="btn-ink">Add line</button>
        </form>
      </section>

      <section className="mt-10" id="cos">
        <h2 className="h-sec">Change orders</h2>
        <RecordBoard empty="No change orders.">
          {coList.map((c) => (
            <RecordCard key={c.id} title={`CO ${c.co_no} · ${c.title}`} meta={c.description || "No description"} aside={money(n(c.amount))}>
              <p><StatusPill status={c.status} />{c.days_added ? ` · ${c.days_added} days` : ""}{c.approval_id && <Link href={`/approvals/${c.approval_id}`} className="ml-2 text-[13px] text-bronze-deep underline">approval</Link>}</p>
              {["Draft", "Rejected"].includes(c.status) && (
                <form action={changeOrderAction} className="mt-2 flex gap-1"><input type="hidden" name="project_id" value={p.id} /><input type="hidden" name="id" value={c.id} />
                  <button name="op" value="submit" className="btn-bronze min-h-9">{c.status === "Rejected" ? "Resubmit" : "Submit for approval"}</button>
                  <button name="op" value="delete" className="btn min-h-9">Delete</button></form>)}
            </RecordCard>
          ))}
        </RecordBoard>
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
        <RecordBoard empty="No pay applications yet.">
          {appList.map((a) => (
            <RecordCard key={a.id} title={<Link href={`/projects/${p.id}/finance/pay-apps/${a.id}`} className="text-bronze-deep underline">Pay application #{a.app_no}</Link>} meta={`Period to ${fmtDate(a.period_to)}${a.paid_at ? ` · paid ${fmtDate(a.paid_at)}` : ""}`} aside={a.amount_due != null ? money(n(a.amount_due)) : "Not entered"}>
              <p><StatusPill status={a.status} />{a.paid_amount != null ? ` · paid ${money(n(a.paid_amount))}` : ""}</p>
            </RecordCard>
          ))}
        </RecordBoard>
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
        <RecordBoard empty="No costs recorded.">
          {costList.map((c) => (
            <RecordCard key={c.id} title={c.vendor || c.category} meta={`${fmtDate(c.cost_date)} · ${c.category}${c.invoice_no ? ` · invoice ${c.invoice_no}` : ""}`} aside={money(n(c.amount))}>
              <p>{c.description || "No description"}</p>
              <form action={deleteJobCost} className="mt-2"><input type="hidden" name="project_id" value={p.id} /><input type="hidden" name="id" value={c.id} /><button className="text-[13px] text-mut underline">Delete</button></form>
            </RecordCard>
          ))}
        </RecordBoard>
      </section>
    </div>
  );
}
