import Link from "next/link";
import { FINANCE, requireRole } from "@/lib/auth";
import { fmtDate, money } from "@/lib/format";
import { AGING_BUCKETS, ageDays, n, type ChangeOrder, type JobCost, type PayApp, type PayAppLine } from "@/lib/finance";
import type { Project } from "@/lib/projects";
import StatusPill from "@/components/StatusPill";
import { Kpi, KpiRow } from "@/components/ui";
import { RecordBoard, RecordCard } from "@/components/RecordBoard";
import { arAgingBuckets, arAgingInconsistency, latestReport, receivablesFromReports } from "@/lib/dashboard";
import { SignedBars } from "@/components/dashboard/Charts";
import type { FinancialReport } from "@/lib/business";

const csvCell = (v: unknown) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

export default async function FinanceOverview() {
  const { supabase } = await requireRole(FINANCE);
  const moneyRows = await supabase.rpc("job_contract_list");
  const moneyById = new Map(((moneyRows.data ?? []) as { id: string; contract_value: number | null; budget: number | null }[]).map((r) => [r.id, r]));
  const [{ data: jobs }, { data: apps }, { data: cos }, { data: costs }, { data: lines }, { data: reports }] = await Promise.all([
    supabase.from("jobs").select("id,name,job_no,client,location,status,active,pm_id,super_id,start_date,end_date,prevailing_wage,bid_id,created_at,updated_at").order("name"),
    supabase.from("pay_apps").select("*").order("submitted_at", { ascending: true }),
    supabase.from("change_orders").select("*"),
    supabase.from("job_costs").select("project_id,amount,category"),
    supabase.from("pay_app_lines").select("pay_app_id,this_period,stored_materials"),
    supabase.from("financial_reports").select("id,report_type,period_start,period_end,as_of,snapshot,created_at").order("as_of", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).limit(40),
  ]);
  const projects = ((jobs ?? []) as Project[]).map((p) => ({ ...p, contract_value: moneyById.get(p.id)?.contract_value ?? null, budget: moneyById.get(p.id)?.budget ?? null }));
  const appList = (apps ?? []) as PayApp[];
  const coList = (cos ?? []) as ChangeOrder[];
  const costList = (costs ?? []) as Pick<JobCost, "project_id" | "amount" | "category">[];
  const lineList = (lines ?? []) as Pick<PayAppLine, "pay_app_id" | "this_period" | "stored_materials">[];
  const pname = (id: string) => projects.find((p) => p.id === id)?.name ?? "—";
  const open = appList.filter((a) => ["Submitted", "Approved"].includes(a.status));
  const buckets = AGING_BUCKETS.map(([label, lo, hi]) => ({ label, items: open.filter((a) => { const d = ageDays(a.submitted_at!); return d >= lo && d <= hi; }) }));
  const reportRows = (reports ?? []) as FinancialReport[];
  const storedReceivables = receivablesFromReports(latestReport(reportRows, "A/R aging")?.snapshot, latestReport(reportRows, "Balance Sheet")?.snapshot);
  const payAppReceivables = open.length ? open.reduce((t, a) => t + n(a.amount_due), 0) : null;
  const receivablesLabel = storedReceivables.value != null ? money(storedReceivables.value) : payAppReceivables != null ? money(payAppReceivables) : "Not entered";
  const agingBuckets = arAgingBuckets(latestReport(reportRows, "A/R aging")?.snapshot);
  const agingGap = arAgingInconsistency(storedReceivables.value, agingBuckets);
  const rows = projects.filter((p) => n(p.contract_value) || appList.some((a) => a.project_id === p.id) || costList.some((c) => c.project_id === p.id)).map((p) => {
    const mine = appList.filter((a) => a.project_id === p.id);
    const work = lineList.filter((l) => mine.some((a) => a.id === l.pay_app_id)).reduce((t, l) => t + n(l.this_period), 0);
    const co = coList.filter((c) => c.project_id === p.id && c.status === "Approved").reduce((t, c) => t + n(c.amount), 0);
    const cost = costList.filter((c) => c.project_id === p.id).reduce((t, c) => t + n(c.amount), 0);
    const paid = mine.reduce((t, a) => t + n(a.paid_amount), 0);
    const certified = mine.filter((a) => a.status !== "Draft").reduce((t, a) => t + n(a.amount_due), 0);
    return { p, revised: n(p.contract_value) + co, work, cost, paid, ar: certified - paid, margin: work ? ((work - cost) / work) * 100 : null };
  });
  const pendingCO = coList.filter((c) => c.status === "Pending");
  const invoices = appList.filter((a) => a.status !== "Draft");
  const csv = ["Invoice no,Customer,Project,Job no,Period to,Submitted,Amount due,Status,Paid amount,Paid on,Reference",
    ...invoices.map((a) => { const p = projects.find((x) => x.id === a.project_id); return [`${p?.job_no ?? "PRJ"}-${a.app_no}`, p?.client ?? "", p?.name ?? "", p?.job_no ?? "", a.period_to, a.submitted_at?.slice(0, 10) ?? "", n(a.amount_due).toFixed(2), a.status, a.paid_amount != null ? n(a.paid_amount).toFixed(2) : "", a.paid_at ?? "", a.payment_ref ?? ""].map(csvCell).join(","); })].join("\n");

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Books</p><h1 className="h-page mt-1">Finance</h1><p className="mt-2 text-mut">Receivables, billing and job cost across all projects</p></div>
        {invoices.length > 0 && <a className="btn-ink" download="rosenex_invoices.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`}>Invoices CSV (QuickBooks import)</a>}
      </div>
      <KpiRow>
        <Kpi label="Open receivables" value={receivablesLabel} tone={storedReceivables.value ? "bronze" : undefined} />
        {(agingBuckets ?? buckets.map((b) => ({ label: b.label, value: open.length ? b.items.reduce((t, a) => t + n(a.amount_due), 0) : null }))).map((b) => (
          <Kpi key={b.label} label={`AR ${b.label}`} value={b.value == null ? "Not entered" : money(b.value)} />
        ))}
        <Kpi label="Change orders pending" value={String(pendingCO.length)} href="/approvals?view=all" />
      </KpiRow>
      {agingBuckets ? <p className="mt-3 text-[13px] text-mut">Aging amounts come from the stored A/R snapshot. A negative bucket is the stored figure, not a calculated balance.</p> : null}
      {agingGap ? <p className="mt-2 text-[13px] text-bronze-deep">The stored A/R snapshot is internally inconsistent. Open receivables are {money(agingGap.total)}. The stored buckets add to {money(agingGap.bucketSum)}{agingGap.negative.length ? `, and ${agingGap.negative.map((b) => `${b.label} is ${money(b.value ?? 0)}`).join(", ")}` : ""}. These stored figures are shown as recorded. No reconciled total is calculated.</p> : null}
      {agingBuckets ? <section className="card mt-6"><h2 className="h-sec">Stored A/R aging</h2><div className="mt-3"><SignedBars rows={agingBuckets.filter((b) => b.value != null).map((b) => ({ key: b.label, label: b.label, value: b.value as number }))} empty="No stored aging buckets." /></div></section> : null}

      <h2 className="h-sec mt-8">Unpaid pay applications</h2>
      <RecordBoard empty={storedReceivables.value != null ? "No unpaid pay applications. The receivables figure above is the stored A/R snapshot." : "No unpaid pay applications."}>
        {open.map((a) => (
          <RecordCard key={a.id} title={<Link href={`/projects/${a.project_id}/finance/pay-apps/${a.id}`} className="text-bronze-deep underline">{pname(a.project_id)} · #{a.app_no}</Link>} meta={`Submitted ${fmtDate(a.submitted_at)} · ${ageDays(a.submitted_at!)} days`} aside={money(n(a.amount_due))}>
            <StatusPill status={a.status} />
          </RecordCard>
        ))}
      </RecordBoard>
      <p className="mt-2 text-[13px] text-mut">California public agencies must pay undisputed progress payments within 30 days (Public Contract Code 20104.50). Over 30 days, interest may be owed.</p>

      <h2 className="h-sec mt-8">Job cost by project</h2>
      <RecordBoard empty="Set a contract value on a project to start tracking.">
        {rows.map((r) => (
          <RecordCard key={r.p.id} title={<Link href={`/projects/${r.p.id}/finance`} className="text-bronze-deep underline">{r.p.name}</Link>} meta={r.p.client || "No client"} aside={r.revised ? money(r.revised, 0) : "Not entered"}>
            <div className="grid gap-2 sm:grid-cols-3">
              <span>Work billed {money(r.work, 0)}</span>
              <span>{r.revised ? `${((r.work / r.revised) * 100).toFixed(0)}% billed` : "Percent billed not entered"}</span>
              <span>Cost {money(r.cost, 0)}</span>
              <span>Margin {r.margin == null ? "Not entered" : `${r.margin.toFixed(0)}%`}</span>
              <span>Receivable {money(r.ar, 0)}</span>
              <span>Paid {money(r.paid, 0)}</span>
            </div>
          </RecordCard>
        ))}
      </RecordBoard>
    </div>
  );
}
