import Link from "next/link";
import { notFound } from "next/navigation";
import { FINANCE, requireRole } from "@/lib/auth";
import { COMPANY } from "@/lib/company";
import { fmtDate, fmtDateTime, money } from "@/lib/format";
import { n, type ChangeOrder, type PayApp, type PayAppLine, type PayAppTotals, type SovItem } from "@/lib/finance";
import type { Project } from "@/lib/projects";
import { PAYROLL_ROLES } from "@/lib/approvals";
import StatusPill from "@/components/StatusPill";
import Flash from "@/components/Flash";
import PrintButton from "@/components/PrintButton";
import { advancePayApp, savePayAppLines } from "../../actions";

export default async function PayAppPage({ params, searchParams }: PageProps<"/projects/[id]/finance/pay-apps/[aid]">) {
  const { id, aid } = await params;
  const sp = await searchParams;
  const { supabase, profile } = await requireRole(FINANCE);
  const [{ data: proj }, { data: appRow }] = await Promise.all([
    supabase.from("jobs").select("id,name,job_no,client,location,status").eq("id", id).maybeSingle(),
    supabase.from("pay_apps").select("*").eq("id", aid).eq("project_id", id).maybeSingle(),
  ]);
  if (!proj || !appRow) notFound();
  const p = proj as Project, a = appRow as PayApp;
  const [{ data: sov }, { data: cos }, { data: apps }, { data: totalsRows }] = await Promise.all([
    supabase.from("sov_items").select("*").eq("project_id", id).order("line_no"),
    supabase.from("change_orders").select("*").eq("project_id", id).eq("status", "Approved").order("co_no"),
    supabase.from("pay_apps").select("id,app_no").eq("project_id", id).lte("app_no", a.app_no),
    supabase.rpc("pay_app_totals", { p_id: aid }),
  ]);
  const ids = (apps ?? []).map((x) => x.id);
  const { data: lines } = await supabase.from("pay_app_lines").select("*").in("pay_app_id", ids);
  const all = (lines ?? []) as PayAppLine[];
  const prevIds = new Set((apps ?? []).filter((x) => x.app_no < a.app_no).map((x) => x.id));
  const t = ((totalsRows ?? [])[0] ?? null) as PayAppTotals | null;
  const draft = a.status === "Draft";
  const isFinance = PAYROLL_ROLES.includes(profile.role);

  type Row = { key: string; label: string; desc: string; value: number; line: PayAppLine | undefined; prev: number };
  const rows: Row[] = [
    ...((sov ?? []) as SovItem[]).map((x) => ({ key: x.id, label: String(x.line_no), desc: x.description, value: n(x.scheduled_value),
      line: all.find((l) => l.pay_app_id === aid && l.sov_item_id === x.id), prev: all.filter((l) => prevIds.has(l.pay_app_id) && l.sov_item_id === x.id).reduce((s, l) => s + n(l.this_period), 0) })),
    ...((cos ?? []) as ChangeOrder[]).map((c) => ({ key: c.id, label: `CO ${c.co_no}`, desc: c.title, value: n(c.amount),
      line: all.find((l) => l.pay_app_id === aid && l.change_order_id === c.id), prev: all.filter((l) => prevIds.has(l.pay_app_id) && l.change_order_id === c.id).reduce((s, l) => s + n(l.this_period), 0) })),
  ].filter((r) => r.line || r.prev);
  const tot = rows.reduce((s, r) => ({ value: s.value + r.value, prev: s.prev + r.prev, tp: s.tp + n(r.line?.this_period), sm: s.sm + n(r.line?.stored_materials) }), { value: 0, prev: 0, tp: 0, sm: 0 });

  const g702: [string, number | undefined][] = t ? [
    ["1. Original contract sum", t.original_contract], ["2. Net change by change orders", t.change_orders], ["3. Contract sum to date", t.contract_to_date],
    ["4. Total completed and stored to date", t.completed_to_date], [`5. Retention (${a.retention_pct}%)`, t.retention], ["6. Total earned less retention", t.earned_less_retention],
    ["7. Less previous certificates for payment", t.previous_certificates], ["8. Current payment due", t.current_due], ["9. Balance to finish, including retention", t.balance_to_finish],
  ] : [];

  return (
    <div>
      <div className="print:hidden"><Link href={`/projects/${p.id}/finance#payapps`} className="text-sm font-semibold text-bronze-deep">← Finance · {p.name}</Link></div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3"><h1 className="h-page">Pay application #{a.app_no}</h1><StatusPill status={a.status} /></div>
        <PrintButton />
      </div>
      <p className="text-[15px]">{COMPANY.name} · {COMPANY.license} · {p.client ?? "Owner"} · {p.name}{p.job_no ? ` (${p.job_no})` : ""} · Period to {fmtDate(a.period_to)}</p>
      <div className="print:hidden"><Flash sp={sp} /></div>

      <section className="card mt-5">
        <h2 className="h-sec">Application summary</h2>
        <table className="mt-3 w-full max-w-xl text-[15px]"><tbody>{g702.map(([k, v]) => (
          <tr key={k} className={k.startsWith("8.") ? "font-bold text-ink" : ""}><td className="py-1">{k}</td><td className="num py-1">{money(n(v))}</td></tr>))}</tbody></table>
        {a.submitted_at && <p className="mt-3 text-[13px] text-mut">Submitted {fmtDateTime(a.submitted_at)}{a.approved_at ? ` · approved ${fmtDateTime(a.approved_at)}` : ""}{a.paid_at ? ` · paid ${money(n(a.paid_amount))} on ${fmtDate(a.paid_at)}${a.payment_ref ? ` (ref ${a.payment_ref})` : ""}` : ""}</p>}
      </section>

      <form action={savePayAppLines}>
        <input type="hidden" name="project_id" value={p.id} /><input type="hidden" name="pay_app_id" value={a.id} />
        <h2 className="h-sec mt-8">Continuation sheet</h2>
        <div className="mt-3 overflow-x-auto"><table className="tbl min-w-[1000px]">
          <thead><tr><th>Item</th><th>Description</th><th className="num">Scheduled value</th><th className="num">Previous</th><th className="num">This period</th><th className="num">Materials stored</th><th className="num">Completed & stored</th><th className="num">%</th><th className="num">Balance</th></tr></thead>
          <tbody>{rows.map((r) => { const tp = n(r.line?.this_period), sm = n(r.line?.stored_materials), done = r.prev + tp + sm; return (
            <tr key={r.key}><td>{r.label}</td><td>{r.desc}</td><td className="num">{money(r.value)}</td><td className="num">{money(r.prev)}</td>
              <td className="num">{draft && r.line ? <><input type="hidden" name="line_id" value={r.line.id} /><input name={`tp_${r.line.id}`} defaultValue={tp || ""} inputMode="decimal" className="input w-32 text-right" /></> : money(tp)}</td>
              <td className="num">{draft && r.line ? <input name={`sm_${r.line.id}`} defaultValue={sm || ""} inputMode="decimal" className="input w-28 text-right" /> : money(sm)}</td>
              <td className="num">{money(done)}</td><td className="num">{r.value ? ((done / r.value) * 100).toFixed(0) : 0}%</td><td className="num">{money(r.value - done)}</td></tr>); })}
            <tr className="font-bold"><td colSpan={2}>Totals</td><td className="num">{money(tot.value)}</td><td className="num">{money(tot.prev)}</td><td className="num">{money(tot.tp)}</td><td className="num">{money(tot.sm)}</td><td className="num">{money(tot.prev + tot.tp + tot.sm)}</td><td className="num">{tot.value ? (((tot.prev + tot.tp + tot.sm) / tot.value) * 100).toFixed(0) : 0}%</td><td className="num">{money(tot.value - tot.prev - tot.tp - tot.sm)}</td></tr>
          </tbody></table></div>
        {draft && (
          <div className="card mt-4 flex flex-wrap items-end gap-3 print:hidden">
            <label className="label">Period to<input type="date" name="period_to" defaultValue={a.period_to} className="input" /></label>
            <label className="label">Retention %<input name="retention_pct" defaultValue={a.retention_pct} inputMode="decimal" className="input w-24" /></label>
            <label className="label min-w-[240px] flex-1">Notes<input name="notes" defaultValue={a.notes ?? ""} maxLength={1000} className="input" /></label>
            <button className="btn-ink">Save amounts</button>
          </div>
        )}
      </form>
      {a.notes && !draft && <p className="mt-3 text-[15px]"><b>Notes:</b> {a.notes}</p>}

      <div className="mt-6 flex flex-wrap gap-3 print:hidden">
        {draft && <>
          <form action={advancePayApp}><input type="hidden" name="project_id" value={p.id} /><input type="hidden" name="pay_app_id" value={a.id} /><button name="to" value="Submitted" className="btn-bronze">Submit to owner ({money(n(t?.current_due))} due)</button></form>
          <form action={advancePayApp}><input type="hidden" name="project_id" value={p.id} /><input type="hidden" name="pay_app_id" value={a.id} /><label className="mr-2 text-[13px]"><input type="checkbox" required className="mr-1" />Confirm</label><button name="to" value="delete" className="btn">Delete draft</button></form>
        </>}
        {a.status === "Submitted" && isFinance && <>
          <form action={advancePayApp}><input type="hidden" name="project_id" value={p.id} /><input type="hidden" name="pay_app_id" value={a.id} /><button name="to" value="Approved" className="btn-ink">Owner approved</button></form>
          <form action={advancePayApp}><input type="hidden" name="project_id" value={p.id} /><input type="hidden" name="pay_app_id" value={a.id} /><button name="to" value="Draft" className="btn">Reopen as draft</button></form>
        </>}
        {["Submitted", "Approved"].includes(a.status) && isFinance && (
          <form action={advancePayApp} className="card flex flex-wrap items-end gap-3">
            <input type="hidden" name="project_id" value={p.id} /><input type="hidden" name="pay_app_id" value={a.id} />
            <label className="label">Amount received ($)<input name="paid_amount" defaultValue={a.amount_due ?? ""} inputMode="decimal" className="input" required /></label>
            <label className="label">Date<input type="date" name="paid_at" defaultValue={new Date().toISOString().slice(0, 10)} className="input" /></label>
            <label className="label">Check / ref #<input name="payment_ref" maxLength={60} className="input" /></label>
            <button name="to" value="Paid" className="btn-bronze">Record payment</button>
          </form>
        )}
        {!draft && !isFinance && a.status !== "Paid" && <p className="text-mut">Finance records owner approval and payment.</p>}
      </div>
    </div>
  );
}
