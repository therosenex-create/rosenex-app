import Link from "next/link";
import { FINANCE, requireRole } from "@/lib/auth";
import { fmtDate, money } from "@/lib/format";
import { AGING_BUCKETS, ageDays, n, type ChangeOrder, type JobCost, type PayApp, type PayAppLine } from "@/lib/finance";
import type { Project } from "@/lib/projects";
import StatusPill from "@/components/StatusPill";
import { Kpi, KpiRow } from "@/components/ui";
import RingStat from "@/components/RingStat";

const csvCell = (v: unknown) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

export default async function FinanceOverview() {
  const { supabase } = await requireRole(FINANCE);
  const moneyRows = await supabase.rpc("job_contract_list");
  const moneyById = new Map(((moneyRows.data ?? []) as { id: string; contract_value: number | null; budget: number | null }[]).map((r) => [r.id, r]));
  const [{ data: jobs }, { data: apps }, { data: cos }, { data: costs }, { data: lines }] = await Promise.all([
    supabase.from("jobs").select("id,name,job_no,client,location,status,active,pm_id,super_id,start_date,end_date,prevailing_wage,bid_id,created_at,updated_at").order("name"),
    supabase.from("pay_apps").select("*").order("submitted_at", { ascending: true }),
    supabase.from("change_orders").select("*"),
    supabase.from("job_costs").select("project_id,amount,category"),
    supabase.from("pay_app_lines").select("pay_app_id,this_period,stored_materials"),
  ]);
  const projects = ((jobs ?? []) as Project[]).map((p) => ({ ...p, contract_value: moneyById.get(p.id)?.contract_value ?? null, budget: moneyById.get(p.id)?.budget ?? null }));
  const appList = (apps ?? []) as PayApp[];
  const coList = (cos ?? []) as ChangeOrder[];
  const costList = (costs ?? []) as Pick<JobCost, "project_id" | "amount" | "category">[];
  const lineList = (lines ?? []) as Pick<PayAppLine, "pay_app_id" | "this_period" | "stored_materials">[];
  const pname = (id: string) => projects.find((p) => p.id === id)?.name ?? "—";
  const open = appList.filter((a) => ["Submitted", "Approved"].includes(a.status));
  const buckets = AGING_BUCKETS.map(([label, lo, hi]) => ({ label, items: open.filter((a) => { const d = ageDays(a.submitted_at!); return d >= lo && d <= hi; }) }));
  const ar = open.reduce((t, a) => t + n(a.amount_due), 0);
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
      <div className="mt-6 grid gap-3 md:grid-cols-3">
        <RingStat label="Open pay apps" value={String(open.length)} hint={open.length ? money(ar, 0) : "None outstanding"} pct={invoices.length ? open.length / invoices.length : null} />
        <RingStat label="Pending change orders" value={String(pendingCO.length)} hint={`${coList.length} change orders on file`} pct={coList.length ? pendingCO.length / coList.length : null} />
        <RingStat label="Projects with cost records" value={String(rows.length)} hint={`${projects.length} projects`} pct={projects.length ? rows.length / projects.length : null} />
      </div>
      <KpiRow>
        <Kpi label="Open receivables" value={money(ar, 0)} tone={ar ? "bronze" : undefined} />
        {buckets.map((b) => <Kpi key={b.label} label={`AR ${b.label}`} value={money(b.items.reduce((t, a) => t + n(a.amount_due), 0), 0)} tone={b.label === "Over 90" && b.items.length ? "bronze" : undefined} />)}
        <Kpi label="Change orders pending" value={String(pendingCO.length)} href="/approvals?view=all" />
      </KpiRow>

      <h2 className="h-sec mt-8">Unpaid pay applications</h2>
      <div className="mt-3 overflow-x-auto"><table className="tbl min-w-[760px]">
        <thead><tr><th>Project</th><th>App</th><th>Submitted</th><th className="num">Days</th><th>Status</th><th className="num">Amount due</th></tr></thead>
        <tbody>{open.map((a) => (
          <tr key={a.id}><td>{pname(a.project_id)}</td><td><Link href={`/projects/${a.project_id}/finance/pay-apps/${a.id}`} className="font-semibold text-bronze-deep underline">#{a.app_no}</Link></td>
            <td>{fmtDate(a.submitted_at)}</td><td className={`num ${ageDays(a.submitted_at!) > 60 ? "font-semibold text-bronze" : ""}`}>{ageDays(a.submitted_at!)}</td><td><StatusPill status={a.status} /></td><td className="num">{money(n(a.amount_due))}</td></tr>
        ))}{!open.length && <tr><td colSpan={6} className="py-4 text-center text-mut">Nothing outstanding.</td></tr>}</tbody></table></div>
      <p className="mt-2 text-[13px] text-mut">California public agencies must pay undisputed progress payments within 30 days (Public Contract Code 20104.50). Over 30 days, interest may be owed.</p>

      <h2 className="h-sec mt-8">Job cost by project</h2>
      <div className="mt-3 overflow-x-auto"><table className="tbl min-w-[900px]">
        <thead><tr><th>Project</th><th className="num">Revised contract</th><th className="num">Work billed</th><th className="num">% billed</th><th className="num">Cost to date</th><th className="num">Margin</th><th className="num">Receivable</th><th className="num">Paid</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.p.id}><td><Link href={`/projects/${r.p.id}/finance`} className="font-semibold text-bronze-deep underline">{r.p.name}</Link><span className="block text-[13px] text-mut">{r.p.client ?? ""}</span></td>
            <td className="num">{money(r.revised, 0)}</td><td className="num">{money(r.work, 0)}</td><td className="num">{r.revised ? ((r.work / r.revised) * 100).toFixed(0) : 0}%</td>
            <td className="num">{money(r.cost, 0)}</td><td className={`num ${r.margin != null && r.margin < 10 ? "font-semibold text-bronze" : ""}`}>{r.margin == null ? "—" : `${r.margin.toFixed(0)}%`}</td>
            <td className="num">{money(r.ar, 0)}</td><td className="num">{money(r.paid, 0)}</td></tr>
        ))}{!rows.length && <tr><td colSpan={8} className="py-4 text-center text-mut">Set a contract value on a project to start tracking.</td></tr>}</tbody></table></div>
    </div>
  );
}
