import Link from "next/link";
import { FINANCE, OFFICE, requireRole, ROLE_LABEL, isAssignableStaff, type Profile } from "@/lib/auth";
import { ATTENDANCE_RESTRICTED, BOOKS_RESTRICTED, canReviewCrewTime, canSeeSchedules } from "@/lib/crewAccess";
import { bidAmountsEntered, calc, OPEN, WON, type Bid } from "@/lib/bid";
import { daysTo, fmtDate, fmtDateTime, fmtTime, money } from "@/lib/format";
import { dayKey, serverNow, weekDays, weekStart, workedMs, type Entry } from "@/lib/time";
import { LEAD_STATUSES, OPEN_LEAD, todayKey, type Lead } from "@/lib/leads";
import type { SupabaseClient } from "@supabase/supabase-js";
import StatusPill from "@/components/StatusPill";
import { Empty, Panel } from "@/components/ui";
import { approverRoles, PAYROLL_ROLES, TIME_APPROVERS, type Approval } from "@/lib/approvals";
import { FieldDesk } from "@/components/FieldDesk";
import { FinancialChart, Funnel, HoursChart, ProportionBar, Ring, Sparkline } from "@/components/dashboard/Charts";
import Portfolio from "@/components/dashboard/Portfolio";
import DashboardBoard from "@/components/DashboardBoard";
import {
  OPEN_CASES, buildMonthSeries, greetingForHour, groupCountValue, hoursByDay, pacificHour, pacificLongDate,
  arAgingBuckets, arAgingConflictLabel, arAgingInconsistency, latestReport, parseArAging, parseBalanceSheet, parseProfitAndLoss, payablesFromReports, receivablesFromReports, receivablesOverdueHint, recordedMoney,
  snapshotFreshness, taskProgress,
} from "@/lib/dashboard";
import { loadDirectory, loadExcludedPunchIds, markExcluded } from "@/lib/directory";
import { moneyValue, type FinancialReport } from "@/lib/business";

type JobRow = {
  id: string; name: string; active: boolean; status: string; pm_id: string | null; super_id: string | null;
  contract_value: number | null; end_date: string | null; client: string | null; job_no: string | null;
};
type TaskRow = { id: string; title: string; project_id: string | null; assignee_id: string | null; due_date: string | null; status: string };
type PersonRow = { id: string; full_name: string | null; email: string | null; role: string; active: boolean; access_state?: string | null; employment_status?: string | null };

async function load(supabase: SupabaseClient, finance: boolean, admin: boolean, ceo: boolean) {
  const week = weekStart(0).toISOString();
  const last = weekStart(1).toISOString();
  const [
    bids, leads, reqs, open, weekEntries, lastWeek, people, jobs, tasks, allTasks, sheets, approvals,
    txns, payments, reports, bills, corrections, batches, cases, incidents, inspections, training,
    audit, activity, docs, files, reportsRecent, todaySchedule, todayReports,
  ] = await Promise.all([
    supabase.from("bids").select("*"),
    supabase.from("leads").select("*").order("created_at", { ascending: false }).limit(500),
    supabase.from("bid_requests").select("id,project_name,status,created_at,bid_due,quote_amount").order("created_at", { ascending: false }).limit(200),
    supabase.from("time_entries_effective").select("*").is("clock_out", null),
    supabase.from("time_entries").select("*").is("voided_at", null).gte("clock_in", week),
    supabase.from("time_entries").select("*").is("voided_at", null).gte("clock_in", last).lt("clock_in", week),
    loadDirectory(supabase).then((data) => ({ data })),
    supabase.from("jobs").select("id,name,active,status,pm_id,super_id,end_date,client,job_no"),
    supabase.from("tasks").select("id,title,project_id,assignee_id,due_date,status").neq("status", "Done"),
    supabase.from("tasks").select("id,project_id,status"),
    supabase.from("timesheets").select("id,user_id,week_start,status").in("status", ["Submitted", "Approved"]),
    supabase.from("approvals").select("id,kind,title,amount,requested_by,status").eq("status", "Pending"),
    finance ? supabase.from("financial_transactions").select("id,txn_type,txn_date,amount,memo").order("txn_date", { ascending: false }).limit(800) : Promise.resolve({ data: [] }),
    finance ? supabase.from("payments").select("id,payment_kind,direction,paid_on,amount,method,reference").order("paid_on", { ascending: false }).limit(200) : Promise.resolve({ data: [] }),
    finance ? supabase.from("financial_reports").select("id,report_type,period_start,period_end,as_of,snapshot,created_at").order("as_of", { ascending: false, nullsFirst: false }).order("period_end", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).limit(40) : Promise.resolve({ data: [] }),
    finance ? supabase.from("vendor_bills").select("id,vendor_id,bill_date,due_date,invoice_no,amount,balance,status").in("status", ["Open", "Partial"]).limit(50) : Promise.resolve({ data: [] }),
    supabase.from("time_corrections").select("id,user_id,kind,status,created_at").eq("status", "Pending").order("created_at", { ascending: false }).limit(20),
    finance ? supabase.from("payroll_import_batches").select("id,doc_type,status,pay_date").eq("status", "Review").limit(12) : Promise.resolve({ data: [] }),
    finance ? supabase.from("dir_compliance_cases").select("id,case_number,agency,status,response_due,summary").in("status", [...OPEN_CASES]).limit(20) : Promise.resolve({ data: [] }),
    supabase.from("safety_incidents").select("id,incident_date,incident_type,severity,status").order("incident_date", { ascending: false }).limit(8),
    supabase.from("safety_inspections").select("id,inspection_date,inspection_type,result").order("inspection_date", { ascending: false }).limit(8),
    supabase.from("safety_training_records").select("id,course,expires_on").order("completed_on", { ascending: false }).limit(8),
    ceo ? supabase.from("audit_log").select("id,actor_id,action,table_name,row_id,created_at").order("created_at", { ascending: false }).limit(12) : Promise.resolve({ data: [] }),
    supabase.from("lead_activity").select("id,lead_id,author_id,kind,body,created_at").order("created_at", { ascending: false }).limit(12),
    supabase.from("company_documents").select("id,name,category,created_at,holder_id").order("created_at", { ascending: false }).limit(8),
    supabase.from("project_files").select("id,project_id,name,created_at,category").order("created_at", { ascending: false }).limit(8),
    supabase.from("daily_reports").select("id,project_id,author_id,report_date,status,created_at").order("created_at", { ascending: false }).limit(8),
    supabase.from("schedules").select("user_id,project_id,work_date,published_at,report_time,start_time").eq("work_date", todayKey()).not("published_at", "is", null),
    supabase.from("daily_reports").select("author_id,project_id,report_date").eq("report_date", todayKey()),
  ]);
  return {
    bids: (bids.data ?? []) as Bid[],
    leads: (leads.data ?? []) as Lead[],
    reqs: reqs.data ?? [],
    open: markExcluded((open.data ?? []) as Entry[], await loadExcludedPunchIds(supabase)),
    week: markExcluded((weekEntries.data ?? []) as Entry[], await loadExcludedPunchIds(supabase)),
    lastWeek: markExcluded((lastWeek.data ?? []) as Entry[], await loadExcludedPunchIds(supabase)),
    people: (people.data ?? []) as PersonRow[],
    jobs: (jobs.data ?? []) as JobRow[],
    tasks: (tasks.data ?? []) as TaskRow[],
    allTasks: (allTasks.data ?? []) as { id: string; project_id: string | null; status: string }[],
    sheets: sheets.data ?? [],
    approvals: (approvals.data ?? []) as Pick<Approval, "id" | "kind" | "title" | "amount" | "requested_by" | "status">[],
    txns: (txns.data ?? []) as { id: string; txn_type: string; txn_date: string; amount: number; memo: string | null }[],
    payments: (payments.data ?? []) as { id: string; payment_kind: string; direction: string; paid_on: string; amount: number; method: string; reference: string | null }[],
    reports: (reports.data ?? []) as FinancialReport[],
    bills: (bills.data ?? []) as { id: string; vendor_id: string; bill_date: string; due_date: string | null; invoice_no: string | null; amount: number; balance: number; status: string }[],
    corrections: corrections.data ?? [],
    batches: batches.data ?? [],
    cases: cases.data ?? [],
    incidents: incidents.data ?? [],
    inspections: inspections.data ?? [],
    training: training.data ?? [],
    audit: audit.data ?? [],
    activity: activity.data ?? [],
    docs: docs.data ?? [],
    files: files.data ?? [],
    reportsRecent: reportsRecent.data ?? [],
    todaySchedule: (todaySchedule.data ?? []) as { user_id: string; project_id: string | null; report_time?: string | null; start_time?: string | null }[],
    todayReports: (todayReports.data ?? []) as { author_id: string; project_id: string }[],
  };
}

function KpiTile({
  label, value, hint, href, spark, bar, ring,
}: {
  label: string; value: string; hint: string; href?: string; spark?: number[]; bar?: { value: number; total: number }; ring?: { value: number; total: number };
}) {
  const inner = (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-mut">{label}</div>
        {ring ? <Ring value={ring.value} total={ring.total} /> : spark ? <Sparkline values={spark} /> : null}
      </div>
      <div className="mt-2 min-w-0 break-words font-display text-[clamp(1.15rem,2.4vw,1.65rem)] font-medium leading-tight tracking-tight text-ink tabular-nums">{value}</div>
      <div className="mt-2 text-[12px] text-mut">{hint}</div>
      {bar && <ProportionBar value={bar.value} total={bar.total} />}
    </>
  );
  const cls = "block rounded-[20px] border border-line bg-white px-4 py-5 shadow-[0_10px_28px_rgba(26,25,23,0.04)] transition hover:-translate-y-0.5 hover:shadow-[0_16px_36px_rgba(26,25,23,0.08)]";
  return href ? <Link href={href} className={cls}>{inner}</Link> : <div className={cls}>{inner}</div>;
}

function greeting(p: Profile) {
  const first = p.full_name?.split(" ")[0];
  const hello = greetingForHour(pacificHour());
  return first ? `${hello}, ${first}` : hello;
}

export default async function Dashboard() {
  const { supabase, profile } = await requireRole(OFFICE);
  const finance = FINANCE.includes(profile.role);
  const crewTime = canReviewCrewTime(profile.role);
  const scheduleVisible = canSeeSchedules(profile.role);
  const admin = profile.role === "admin" || profile.role === "executive";
  const d = await load(supabase, finance, admin, profile.role === "admin");
  if (finance) {
    const moneyRows = await supabase.rpc("job_contract_list");
    const byId = new Map(((moneyRows.data ?? []) as { id: string; contract_value: number | null }[]).map((r) => [r.id, r.contract_value]));
    d.jobs = d.jobs.map((j) => ({ ...j, contract_value: byId.has(j.id) ? byId.get(j.id) ?? null : null }));
  }
  const assurance = finance ? await supabase.auth.mfa.getAuthenticatorAssuranceLevel() : null;
  const aal2 = assurance?.data?.currentLevel === "aal2";
  const now = serverNow();
  const name = (id: string | null) => { const p = d.people.find((x) => x.id === id); return p?.full_name || p?.email || "Unassigned"; };
  const hrs = (list: Entry[]) => list.reduce((t, e) => t + workedMs(e, now), 0) / 36e5;
  const openBids = d.bids.filter((b) => OPEN.includes(b.status));
  const wonBids = d.bids.filter((b) => WON.includes(b.status));
  const openLeads = d.leads.filter((l) => OPEN_LEAD.includes(l.status));
  const wonLeads = d.leads.filter((l) => l.status === "Won");
  const today = todayKey();
  const punchedToday = new Set([...d.open, ...d.week].filter((e) => dayKey(e.clock_in) === today && !e.excluded_from_hours).map((e) => e.user_id));
  const nowHm = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
  const notCheckedIn = crewTime ? d.todaySchedule
    .filter((s) => {
      const due = String(s.start_time || s.report_time || "23:59").slice(0, 5);
      return nowHm >= due && !punchedToday.has(s.user_id);
    })
    .map((s) => d.people.find((p) => p.id === s.user_id))
    .filter((p, i, arr): p is PersonRow => !!p && arr.findIndex((x) => x?.id === p.id) === i) : [];
  const reportDue = (s: { report_time?: string | null; start_time?: string | null }) => {
    const due = String(s.report_time || s.start_time || "23:59").slice(0, 5);
    return nowHm >= due;
  };
  const missingReports = crewTime ? d.todaySchedule.filter((s) => s.project_id && punchedToday.has(s.user_id) && reportDue(s) && !d.todayReports.some((r) => r.author_id === s.user_id && r.project_id === s.project_id)) : [];
  const needAction = openLeads.filter((l) => l.status === "New" || (l.follow_up && l.follow_up <= today));
  const upcomingLeads = openLeads.filter((l) => l.bid_due && (daysTo(l.bid_due) ?? -1) >= 0).sort((a, b) => a.bid_due!.localeCompare(b.bid_due!));
  const upcomingBids = openBids.filter((b) => b.due_date && (daysTo(b.due_date) ?? -1) >= 0).sort((a, b) => a.due_date!.localeCompare(b.due_date!));
  const newReqs = d.reqs.filter((r) => ["Received", "Reviewing"].includes(r.status));
  const staff = d.people.filter((p) => p.role !== "customer" && isAssignableStaff(p));
  const activeJobs = d.jobs.filter((j) => j.active || j.status === "Active" || j.status === "Pre-construction");
  const contractJobs = d.jobs.filter((j) => j.contract_value != null);
  const contractRecorded = recordedMoney(contractJobs.map((j) => Number(j.contract_value)));
  const pipelineRecorded = recordedMoney([
    ...openLeads.map((l) => l.estimated_value == null ? null : Number(l.estimated_value)),
    ...openBids.filter((b) => (b.items ?? []).some((item) => Number(item.qty) && Number(item.cost))).map((b) => calc(b).total),
  ]);
  const contractSum = contractRecorded.value;
  const pipeline = pipelineRecorded.value;
  const arReport = latestReport(d.reports, "A/R aging");
  const apReport = latestReport(d.reports, "A/P aging");
  const plReport = latestReport(d.reports, "P&L");
  const bsReport = latestReport(d.reports, "Balance Sheet");
  const receivablesInfo = receivablesFromReports(arReport?.snapshot, bsReport?.snapshot);
  const payablesInfo = payablesFromReports(apReport?.snapshot, bsReport?.snapshot);
  const receivables = receivablesInfo.value;
  const agingBuckets = finance ? arAgingBuckets(arReport?.snapshot) : null;
  const agingGap = finance ? arAgingInconsistency(receivables, agingBuckets) : null;
  const agingConflict = finance ? arAgingConflictLabel(agingGap, parseArAging(arReport?.snapshot).totalOverdue, agingBuckets?.find((b) => b.label === "Current")?.value ?? null) : null;
  const payables = payablesInfo.value;
  const pl = parseProfitAndLoss(plReport?.snapshot);
  const bs = parseBalanceSheet(bsReport?.snapshot);
  const overdueHint = receivablesOverdueHint(receivablesInfo.overdueStatus ?? null, receivablesInfo.overdueInvoiceCount);
  const receivablesHint = !finance
    ? "Books are restricted to the CEO"
    : receivablesInfo.source === "ar"
      ? `A/R snapshot${arReport?.as_of ? ` · ${fmtDate(arReport.as_of)}` : ""}${overdueHint ? ` · ${overdueHint}` : ""}`
      : receivablesInfo.source === "balance-sheet"
        ? "Balance sheet accounts receivable"
        : "No A/R snapshot yet";
  const openBillBalance = d.bills.reduce((t, b) => t + moneyValue(b.balance), 0);
  const weekHours = hrs(d.week);
  const lastHours = hrs(d.lastWeek);
  const pendingActions = (crewTime ? d.corrections.length : 0) + d.tasks.length + (finance ? d.batches.length + d.cases.length : 0);
  const months = buildMonthSeries(d.txns, d.payments, "all");
  const days = weekDays(weekStart(0));
  const hourDays = hoursByDay(d.week, days, workedMs, dayKey, now);
  const jobStatus = groupCountValue(d.jobs, (j) => j.status || "Unspecified", (j) => Number(j.contract_value ?? 0));
  const funnel = LEAD_STATUSES.map((s) => {
    const list = d.leads.filter((l) => l.status === s);
    return { key: s, label: s, count: list.length, value: list.reduce((t, l) => t + Number(l.estimated_value ?? 0), 0) };
  }).filter((r) => r.count);
  const nextDeadline = [...upcomingLeads.map((l) => l.bid_due!), ...upcomingBids.map((b) => b.due_date!)].sort()[0];

  const toApprove = TIME_APPROVERS.includes(profile.role) ? d.sheets.filter((t) => t.status === "Submitted" && t.user_id !== profile.id).length : 0;
  const toLock = PAYROLL_ROLES.includes(profile.role) ? d.sheets.filter((t) => t.status === "Approved").length : 0;
  const decisions = d.approvals.filter((a) => a.requested_by !== profile.id && approverRoles(a.kind, a.amount).includes(profile.role)).length;
  const attention: [string, string][] = [
    ...(toApprove ? [[`${toApprove} timesheet${toApprove === 1 ? "" : "s"} to approve`, "/office/timesheets"] as [string, string]] : []),
    ...(decisions ? [[`${decisions} request${decisions === 1 ? "" : "s"} to decide`, "/approvals?view=waiting"] as [string, string]] : []),
    ...(toLock ? [[`${toLock} approved timesheet${toLock === 1 ? "" : "s"} for payroll`, "/office/timesheets?week=" + (d.sheets.find((t) => t.status === "Approved")?.week_start ?? "")] as [string, string]] : []),
  ];
  const pastDue = (date?: string | null) => Boolean(date && date.slice(0, 10) < today);
  const storedDeadlines = [
    ...attention.map(([label, href]) => ({ key: href, href, title: label, detail: "Waiting on you", pastDue: false })),
    ...d.bids.filter((b) => b.due_date && (daysTo(b.due_date) ?? -1) >= 0).sort((a, b) => a.due_date!.localeCompare(b.due_date!)).map((b) => ({
      key: `bid-${b.id}`, href: `/office/bids/${b.id}`, title: b.name, detail: `${b.status} · due ${fmtDate(b.due_date)}`, pastDue: false,
    })),
    ...upcomingLeads.filter((l) => l.bid_due).slice(0, 4).map((l) => ({
      key: `lead-${l.id}`, href: `/office/inquiries/${l.id}`, title: l.organization || `${l.first_name} ${l.last_name}`, detail: `Inquiry bid due ${fmtDate(l.bid_due)}`, pastDue: false,
    })),
    ...(finance ? d.bills.filter((b) => b.due_date).sort((a, b) => a.due_date!.localeCompare(b.due_date!)).slice(0, 4).map((b) => ({
      key: `bill-${b.id}`, href: "/office/accounting?tab=bills", title: b.invoice_no ? `Bill ${b.invoice_no}` : "Open vendor bill",
      detail: pastDue(b.due_date) ? `Past due · was due ${fmtDate(b.due_date)}` : `Due ${fmtDate(b.due_date)}`,
      pastDue: pastDue(b.due_date),
    })) : []),
    ...(finance ? d.cases.filter((c) => c.response_due).map((c) => ({
      key: `dir-${c.id}`, href: "/office/dir", title: c.case_number || c.agency || "DIR case",
      detail: pastDue(c.response_due) ? `Past due · response was due ${fmtDate(c.response_due)}` : `Response due ${fmtDate(c.response_due)}`,
      pastDue: pastDue(c.response_due),
    })) : []),
    ...(crewTime ? d.corrections.slice(0, 3).map((c) => ({
      key: `corr-${c.id}`, href: "/office/time", title: `${name(c.user_id)} punch correction`, detail: c.kind, pastDue: false,
    })) : []),
  ];

  const leadRow = (l: Lead) => (
    <li key={l.id} className="flex justify-between gap-3 py-2">
      <span><Link href={`/office/inquiries/${l.id}`} className="font-semibold text-bronze-deep underline">{l.organization || `${l.first_name} ${l.last_name}`}</Link>
        <span className="block text-[13px] text-mut">{l.project_type ?? "No type"} · {l.source} · {l.bid_due ? `due ${fmtDate(l.bid_due)}` : l.follow_up ? `follow up ${fmtDate(l.follow_up)}` : fmtDateTime(l.created_at)}</span></span>
      <StatusPill status={l.status} />
    </li>
  );

  const header = (
    <div className="app-rise overflow-hidden rounded-[24px] border border-line bg-[linear-gradient(135deg,#fffdf9_0%,#f4ede3_100%)] px-5 py-6 shadow-[0_16px_40px_rgba(26,25,23,0.06)]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[12px] font-medium uppercase tracking-[0.16em] text-bronze-deep">{pacificLongDate()}</p>
          <h1 className="h-page mt-2">{greeting(profile)}</h1>
          <p className="mt-2 max-w-2xl text-[14px] text-mut">
            {ROLE_LABEL[profile.role]} · {activeJobs.length} active project{activeJobs.length === 1 ? "" : "s"} · {openLeads.length + openBids.length} open pipeline item{openLeads.length + openBids.length === 1 ? "" : "s"} · {pendingActions} pending action{pendingActions === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {pendingActions > 0 && <span className="inline-flex min-h-9 items-center rounded-full bg-[#F4EDE3] px-3 text-[12px] font-medium text-bronze-deep tabular-nums">{pendingActions} pending</span>}
          {profile.role !== "finance" && <Link href="/office/inquiries/new" className="btn">New inquiry</Link>}
          <Link href="/office/projects" className="btn">Projects</Link>
          <Link href="/office/schedule" className="btn">Schedule</Link>
          {finance && <Link href="/office/accounting" className="btn-ink">Accounting</Link>}
        </div>
      </div>
      {attention.length > 0 && (
        <div className="mt-4 rounded-md border border-bronze/30 bg-[#F4EDE3] px-4 py-3 text-[14px]">
          <b className="text-bronze-deep">Waiting on you:</b>{" "}
          {attention.map(([label, href], i) => <span key={href}>{i > 0 && " · "}<Link href={href} className="font-semibold text-bronze-deep underline">{label}</Link></span>)}
        </div>
      )}
    </div>
  );

  if (profile.role === "finance") {
    const byJob = new Map<string, number>();
    d.week.forEach((e) => byJob.set(e.job_name ?? "No job", (byJob.get(e.job_name ?? "No job") ?? 0) + workedMs(e, now) / 36e5));
    const byPerson = new Map<string, number>();
    d.week.forEach((e) => byPerson.set(e.user_id, (byPerson.get(e.user_id) ?? 0) + workedMs(e, now) / 36e5));
    const accepted = d.reqs.filter((r) => ["Accepted", "Awarded"].includes(r.status));
    return (
      <div className="min-w-0 space-y-8">
        {header}
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">This week</p>
        <div className="grid min-w-0 grid-cols-2 gap-3 md:grid-cols-4">
          <KpiTile label="Crew hours this week" value={crewTime ? weekHours.toFixed(1) : "—"} hint={crewTime ? (d.lastWeek.length ? `Last week ${lastHours.toFixed(1)} h` : "No prior period") : ATTENDANCE_RESTRICTED} href="/office/time" spark={crewTime ? hourDays.map((x) => x.hours) : undefined} />
          <KpiTile label="People over 40 h" value={crewTime ? String([...byPerson.values()].filter((h) => h > 40).length) : "—"} hint={crewTime ? "Current week from time entries" : ATTENDANCE_RESTRICTED} />
          <KpiTile label="Awarded contract value" value={finance ? (contractSum != null ? money(contractSum, 0) : "Not entered") : "—"} hint={finance ? (contractJobs.length ? `${contractJobs.length} recorded contracts` : "No contract values entered") : BOOKS_RESTRICTED} />
          <KpiTile label="Open bills" value={finance ? money(openBillBalance) : "—"} hint={finance ? `${d.bills.length} open vendor bills` : "Books are restricted to the CEO"} href={finance ? "/office/accounting?tab=bills" : undefined} />
          <KpiTile label="Outstanding receivables" value={receivables != null ? money(receivables) : "—"} hint={receivablesHint} href={finance ? "/office/accounting?tab=reports" : undefined} />
          <KpiTile label="Accepted portal quotes" value={money(accepted.reduce((t, r) => t + Number(r.quote_amount ?? 0), 0), 0)} hint={`${accepted.length} accepted`} href="/office/requests" />
          <KpiTile label="Active projects" value={String(activeJobs.length)} hint={`${d.jobs.length} total jobs`} href="/office/projects" bar={{ value: activeJobs.length, total: d.jobs.length }} />
          <KpiTile label="Pending actions" value={String(pendingActions)} hint="Tasks on file" />
        </div>
        {finance && (
          <section className="card">
            <h2 className="h-sec">Monthly financial performance</h2>
            <p className="mt-1 text-[13px] text-mut">Partial ledger from imported transactions. This chart does not reconcile to the QuickBooks P&amp;L.</p>
            <div className="mt-3"><FinancialChart series={months} /></div>
          </section>
        )}
        <FieldDesk supabase={supabase} people={d.people} jobs={d.jobs} tasks={d.tasks} openCount={d.open.length} crewTimeVisible={crewTime} booksVisible={finance} scheduleVisible={scheduleVisible} />
        <div className="grid gap-6 lg:grid-cols-3">
          <Panel title="Hours by job, this week" href="/office/time" linkLabel="Export CSV">
            {crewTime ? [...byJob.entries()].sort((a, b) => b[1] - a[1]).map(([job, h]) => <li key={job} className="flex justify-between py-2"><span>{job}</span><span className="num">{h.toFixed(2)} h</span></li>) : null}
            {crewTime && !byJob.size && <Empty>No hours logged this week.</Empty>}
            {!crewTime && <Empty>{ATTENDANCE_RESTRICTED}</Empty>}
          </Panel>
          <Panel title="Hours by person, this week">
            {crewTime ? [...byPerson.entries()].sort((a, b) => b[1] - a[1]).map(([id, h]) => <li key={id} className="flex justify-between py-2"><span>{name(id)}</span><span className={`num ${h > 40 ? "font-semibold text-bronze" : ""}`}>{h.toFixed(2)} h</span></li>) : null}
            {crewTime && !byPerson.size && <Empty>No hours logged this week.</Empty>}
            {!crewTime && <Empty>{ATTENDANCE_RESTRICTED}</Empty>}
          </Panel>
          <Panel title="On the clock now" href="/office/time" linkLabel="Crew time">
            {crewTime ? d.open.map((e) => (
              <li key={e.id} className="flex justify-between gap-3 py-2"><span><b>{name(e.user_id)}</b><span className="block text-[13px] text-mut">{e.job_name ?? "No job"}{e.break_started ? " · on break" : ""}</span></span><span className="whitespace-nowrap">since {fmtTime(e.clock_in)}</span></li>)) : null}
            {crewTime && !d.open.length && <Empty>Nobody is clocked in.</Empty>}
            {!crewTime && <Empty>{ATTENDANCE_RESTRICTED}</Empty>}
          </Panel>
        </div>
      </div>
    );
  }

  if (profile.role === "project_manager") {
    const mine = openLeads.filter((l) => l.assigned_to === profile.id);
    const unassigned = openLeads.filter((l) => !l.assigned_to);
    return (
      <div className="min-w-0 space-y-8">
        {header}
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Assigned work</p>
        <div className="grid min-w-0 grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <KpiTile label="My open inquiries" value={String(mine.length)} hint="Assigned to you" href="/office/inquiries?owner=me" />
          <KpiTile label="My follow-ups due" value={String(mine.filter((l) => l.follow_up && l.follow_up <= today).length)} hint="Current period" href="/office/inquiries?owner=me&view=action" />
          <KpiTile label="Unassigned inquiries" value={String(unassigned.length)} hint="Need an owner" href="/office/inquiries?owner=none" />
          <KpiTile label="Open bids" value={String(openBids.length)} hint={nextDeadline ? `Next due ${fmtDate(nextDeadline)}` : "No upcoming deadline"} href="/office/bids" />
          <KpiTile label="Active projects" value={String(activeJobs.length)} hint={`${d.jobs.length} total`} href="/office/projects" bar={{ value: activeJobs.length, total: d.jobs.length }} />
          <KpiTile label="Crew on the clock" value={crewTime ? String(d.open.length) : "—"} hint={crewTime ? `${weekHours.toFixed(1)} h this week` : ATTENDANCE_RESTRICTED} href="/office/time" />
        </div>
        <FieldDesk supabase={supabase} people={d.people} jobs={d.jobs} tasks={d.tasks} openCount={d.open.length} crewTimeVisible={crewTime} booksVisible={finance} scheduleVisible={scheduleVisible} />
        <div className="grid gap-6 lg:grid-cols-3">
          <Panel title="My inquiries" href="/office/inquiries?owner=me">{mine.slice(0, 8).map(leadRow)}{!mine.length && <Empty>No open inquiries assigned to you.</Empty>}</Panel>
          <Panel title="My projects" href="/office/projects">
            {d.jobs.filter((j) => j.active && (j.pm_id === profile.id || j.super_id === profile.id)).map((j) => { const late = d.tasks.filter((t) => t.project_id === j.id && t.due_date && t.due_date < today).length; return (
              <li key={j.id} className="flex justify-between gap-3 py-2"><Link href={`/projects/${j.id}`} className="font-semibold text-bronze-deep underline">{j.name}</Link><span className="text-[13px] text-mut">{d.tasks.filter((t) => t.project_id === j.id).length} open tasks{late ? `, ${late} late` : ""}</span></li>); })}
            {!d.jobs.some((j) => j.active && (j.pm_id === profile.id || j.super_id === profile.id)) && <Empty>No active projects where you are PM or superintendent.</Empty>}
          </Panel>
          <Panel title="My tasks" href="/tasks">
            {d.tasks.filter((t) => t.assignee_id === profile.id).slice(0, 6).map((t) => <li key={t.id} className="flex justify-between gap-3 py-2"><Link href={`/tasks/${t.id}`} className="text-bronze-deep underline">{t.title}</Link><span className={`text-[13px] ${t.due_date && t.due_date < today ? "font-semibold text-bronze" : "text-mut"}`}>{t.due_date ? fmtDate(t.due_date) : ""}</span></li>)}
            {!d.tasks.some((t) => t.assignee_id === profile.id) && <Empty>No open tasks assigned to you.</Empty>}
          </Panel>
          <Panel title="Bids due next" href="/office/bids">
            {upcomingBids.slice(0, 6).map((b) => { const n = daysTo(b.due_date)!; return (
              <li key={b.id} className="flex justify-between gap-3 py-2"><Link href={`/office/bids/${b.id}`} className="font-semibold text-bronze-deep underline">{b.name}</Link><span className={`whitespace-nowrap ${n <= 7 ? "font-semibold text-bronze" : ""}`}>{fmtDate(b.due_date)} · {n}d</span></li>); })}
            {!upcomingBids.length && <Empty>No upcoming bid dates.</Empty>}
          </Panel>
          <Panel title="On the clock now" href="/office/time" linkLabel="Crew time">
            {crewTime ? d.open.map((e) => (
              <li key={e.id} className="flex justify-between gap-3 py-2"><span><b>{name(e.user_id)}</b><span className="block text-[13px] text-mut">{e.job_name ?? "No job"}{e.break_started ? " · on break" : ""}</span></span><span className="whitespace-nowrap">since {fmtTime(e.clock_in)}</span></li>)) : null}
            {crewTime && !d.open.length && <Empty>Nobody is clocked in.</Empty>}
            {!crewTime && <Empty>{ATTENDANCE_RESTRICTED}</Empty>}
          </Panel>
          <Panel title="Portal requests to review" href="/office/requests">
            {newReqs.slice(0, 6).map((r) => (
              <li key={r.id} className="flex justify-between gap-3 py-2"><Link href={`/office/requests/${r.id}`} className="font-semibold text-bronze-deep underline">{r.project_name}</Link><StatusPill status={r.status} /></li>))}
            {!newReqs.length && <Empty>Nothing waiting.</Empty>}
          </Panel>
        </div>
      </div>
    );
  }

  const timeline = [
    ...d.audit.map((a) => ({ id: `a-${a.id}`, at: a.created_at as string, title: `${a.action} ${a.table_name}`, href: "/office/audit", hint: name(a.actor_id) })),
    ...d.activity.map((a) => ({ id: `l-${a.id}`, at: a.created_at as string, title: a.body as string, href: `/office/inquiries/${a.lead_id}`, hint: `${a.kind} · ${name(a.author_id)}` })),
    ...d.docs.map((doc) => ({ id: `d-${doc.id}`, at: doc.created_at as string, title: doc.name as string, href: "/office/compliance", hint: `Company document · ${doc.category}` })),
    ...d.files.map((f) => ({ id: `f-${f.id}`, at: f.created_at as string, title: f.name as string, href: `/projects/${f.project_id}?tab=files`, hint: `Project file · ${f.category}` })),
    ...d.reportsRecent.map((r) => ({ id: `r-${r.id}`, at: (r.created_at as string) || `${r.report_date}T12:00:00Z`, title: `Daily report · ${fmtDate(r.report_date as string)}`, href: `/projects/${r.project_id}/reports/${r.id}`, hint: name(r.author_id as string) })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12);

  return (
    <div className="min-w-0 space-y-8">
      {header}

      <DashboardBoard>
      <div id="position">
        <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Company position</p>
      <div className="mb-4 rounded-[20px] border border-line bg-white px-5 py-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-mut">Active projects</div>
            <div className="mt-1 font-display text-[28px] tabular-nums">{activeJobs.length}</div>
            <div className="text-[13px] text-mut">{d.jobs.length ? `${activeJobs.length} of ${d.jobs.length} jobs are active` : "No jobs on file"}</div>
          </div>
          <div className="text-[13px] text-mut">{crewTime ? `${weekHours.toFixed(1)} workforce hours this week${d.lastWeek.length ? ` · last week ${lastHours.toFixed(1)} h` : " · no prior week to compare"}` : ATTENDANCE_RESTRICTED}</div>
        </div>
        {d.jobs.length ? <div className="mt-3 h-2 overflow-hidden rounded-full bg-paper-2"><div className="h-full rounded-full bg-ok" style={{ width: `${Math.round((activeJobs.length / d.jobs.length) * 100)}%` }} /></div> : null}
      </div>
      <div className="grid min-w-0 grid-cols-2 gap-3 md:grid-cols-4">
        <KpiTile label="Total contract value" value={finance ? (contractSum != null ? money(contractSum, 0) : "Not entered") : "—"} hint={finance ? (contractJobs.length ? `${contractJobs.length} jobs with a contract value` : "No contract values entered") : BOOKS_RESTRICTED} href="/office/projects" />
        <KpiTile label="Open pipeline value" value={pipeline != null ? money(pipeline, 0) : "Not entered"} hint={pipeline != null ? `${openLeads.length} open inquiries · ${openBids.length} open bids` : "No verified pipeline amounts entered"} href="/office/inquiries" />
        <KpiTile label="Active bids" value={String(openBids.length + openLeads.filter((l) => l.status === "Quoting").length)} hint={nextDeadline ? `Next deadline ${fmtDate(nextDeadline)}` : "No upcoming deadline on file"} href="/office/bids?show=open" />
        <KpiTile label="Awarded contracts" value={wonBids.length + wonLeads.length ? String(wonBids.length + wonLeads.length) : "None recorded"} hint={finance ? (contractSum != null ? money(contractSum, 0) : "No awarded value entered") : BOOKS_RESTRICTED} href="/office/bids?show=Awarded" />
        <KpiTile label="Outstanding receivables" value={receivables != null ? money(receivables) : "Not entered"} hint={finance ? receivablesHint : "Books are restricted to the CEO"} href={finance ? "/office/accounting?tab=reports" : undefined} />
        <KpiTile label="Pending actions" value={String(pendingActions)} hint={`${crewTime ? `${d.corrections.length} corrections · ` : ""}${d.tasks.length} tasks${finance ? ` · ${d.batches.length} payroll · ${d.cases.length} DIR` : ""}`} href="/tasks" />
      </div>
      <div className="mt-4 grid items-start gap-4 xl:grid-cols-2">
        <section className="card min-w-0">
          <h2 className="h-sec">Monthly financial performance</h2>
          <p className="mt-1 text-[13px] text-mut">Partial ledger from imported transactions. This chart does not reconcile to the QuickBooks P&amp;L.</p>
          <div className="mt-3">{finance ? <FinancialChart series={months} /> : <p className="text-[14px] text-mut">Books are restricted to the CEO.</p>}</div>
        </section>
        <section className="card min-w-0">
          <h2 className="h-sec">Deadlines and alerts</h2>
          {storedDeadlines.length ? (
            <ul className="mt-3 divide-y divide-line text-[14px]">
              {storedDeadlines.map((item) => (
                <li key={item.key} className="py-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <Link href={item.href} className="font-medium text-bronze-deep underline">{item.title}</Link>
                    {item.pastDue ? <span className="rounded-full bg-[#F4EDE3] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-bronze-deep">Past due</span> : null}
                  </div>
                  <span className={`block text-[13px] ${item.pastDue ? "font-semibold text-bronze-deep" : "text-mut"}`}>{item.detail}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 rounded-[16px] bg-paper-2 px-4 py-5 text-[14px] text-mut">No stored deadlines or alerts. Bid due dates, bill due dates, DIR response dates, and pending approvals appear here when those records exist.</p>
          )}
        </section>
      </div>
      </div>

      <div id="performance">
        <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Performance</p>
      <div className="grid min-w-0 gap-6 xl:grid-cols-2">
        <section className="card min-w-0">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="h-sec">Monthly financial performance</h2>
            {finance && <Link href="/office/accounting?tab=ledger" className="text-sm font-medium text-bronze-deep underline decoration-bronze/40 underline-offset-4">Ledger</Link>}
          </div>
          <p className="mt-1 text-[13px] text-mut">Partial ledger from imported transactions. This chart does not reconcile to the QuickBooks P&amp;L.</p>
          <div className="mt-3">
            {finance ? (
              <>
                <FinancialChart series={months} />
                <p className="mt-3 text-[13px] text-mut">
                  Latest stored month profit: {months.at(-1) && (months.at(-1)!.revenue || months.at(-1)!.expenses) ? money(months.at(-1)!.revenue - months.at(-1)!.expenses) : "Not entered"}
                </p>
              </>
            ) : <p className="text-[14px] text-mut">Books are restricted to the CEO.</p>}
          </div>
        </section>
        <section className="card min-w-0">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="h-sec">Project portfolio</h2>
            <Link href="/office/projects" className="text-sm font-medium text-bronze-deep underline decoration-bronze/40 underline-offset-4">Projects</Link>
          </div>
          <div className="mt-3"><Portfolio rows={jobStatus} /></div>
        </section>
        <section className="card min-w-0">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="h-sec">Bid pipeline funnel</h2>
            <Link href="/office/inquiries?view=all" className="text-sm font-medium text-bronze-deep underline decoration-bronze/40 underline-offset-4">Inquiries</Link>
          </div>
          <div className="mt-3"><Funnel rows={funnel} /></div>
        </section>
        <section className="card min-w-0">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="h-sec">Workforce utilization</h2>
            <Link href="/office/time" className="text-sm font-medium text-bronze-deep underline decoration-bronze/40 underline-offset-4">Crew time</Link>
          </div>
          <p className="mt-1 text-[13px] text-mut">{crewTime ? "Hours this week from time entries, Monday through Sunday." : ATTENDANCE_RESTRICTED}</p>
          {crewTime && <div className="mt-3"><HoursChart days={hourDays} /></div>}
        </section>
      </div>
      </div>

      <div id="projects">
        <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Projects and actions</p>
      <div className="grid min-w-0 gap-6 xl:grid-cols-3">
        <section className="card xl:col-span-2">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="h-sec">Project command center</h2>
            <Link href="/office/projects" className="text-sm font-medium text-bronze-deep underline decoration-bronze/40 underline-offset-4">View all</Link>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {activeJobs.slice(0, 6).map((j) => {
              const related = d.allTasks.filter((t) => t.project_id === j.id);
              const done = related.filter((t) => t.status === "Done").length;
              const progress = taskProgress(done, related.length);
              const late = d.tasks.filter((t) => t.project_id === j.id && t.due_date && t.due_date < today).length;
              return (
                <Link key={j.id} href={`/projects/${j.id}`} className="rounded-md border border-line bg-paper px-4 py-3 transition hover:border-bronze/40 hover:bg-white">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-medium text-ink">{j.name}</div>
                      <div className="text-[12px] text-mut">{[j.job_no, j.client].filter(Boolean).join(" · ") || "No job number"}</div>
                    </div>
                    <StatusPill status={j.status} />
                  </div>
                  <div className="mt-3 flex items-center justify-between text-[12px] text-mut">
                    <span>{progress.label}</span>
                    <span className="tabular-nums">{finance && j.contract_value != null ? money(Number(j.contract_value), 0) : finance ? "Not entered" : "Assigned project"}{j.end_date ? ` · ${fmtDate(j.end_date)}` : ""}{late ? ` · ${late} late` : ""}</span>
                  </div>
                  {progress.pct != null && <ProportionBar value={done} total={related.length} />}
                </Link>
              );
            })}
            {!activeJobs.length && <p className="text-[14px] text-mut">No active projects.</p>}
          </div>
        </section>

        <section className="card">
          <h2 className="h-sec">Action center</h2>
          <ul className="mt-3 divide-y divide-line">
            {!crewTime && <li className="py-2 text-[13px] text-mut">{ATTENDANCE_RESTRICTED}</li>}
            {notCheckedIn.map((p) => (
              <li key={`in-${p.id}`} className="py-2 text-[13px]"><Link href="/office/attendance" className="font-medium text-bronze-deep underline">Not checked in</Link><span className="block text-mut">{p.full_name || p.email}</span></li>
            ))}
            {missingReports.map((row) => (
              <li key={`rpt-${row.user_id}-${row.project_id}`} className="py-2 text-[13px]"><Link href="/office/attendance" className="font-medium text-bronze-deep underline">Missing daily report</Link><span className="block text-mut">{name(row.user_id)} · {d.jobs.find((j) => j.id === row.project_id)?.name ?? "Project"}</span></li>
            ))}
            {d.corrections.slice(0, 4).map((c) => (
              <li key={c.id} className="flex justify-between gap-2 py-2 text-[13px]"><span><Link href="/office/time" className="font-medium text-bronze-deep underline">Time correction</Link><span className="block text-mut">{name(c.user_id)} · {c.kind}</span></span><span className="text-bronze-deep">Pending</span></li>
            ))}
            {d.tasks.slice(0, 4).map((t) => (
              <li key={t.id} className="py-2 text-[13px]"><Link href={`/tasks/${t.id}`} className="font-medium text-bronze-deep underline">{t.title}</Link><span className="block text-mut">{t.due_date ? fmtDate(t.due_date) : "No due date"}</span></li>
            ))}
            {finance && !aal2 && <li className="py-2 text-[13px] text-mut">Enable two-factor to view payroll and employee compensation.</li>}
            {finance && aal2 && d.batches.map((b) => (
              <li key={b.id} className="py-2 text-[13px]"><Link href="/office/payroll" className="font-medium text-bronze-deep underline">Payroll {b.doc_type}</Link><span className="block text-mut">{b.status}{b.pay_date ? ` · ${fmtDate(b.pay_date)}` : ""}</span></li>
            ))}
            {d.cases.slice(0, 3).map((c) => (
              <li key={c.id} className="py-2 text-[13px]"><Link href="/office/dir?tab=cases" className="font-medium text-bronze-deep underline">{c.case_number}</Link><span className="block text-mut">{c.agency} · {c.status}</span></li>
            ))}
            {crewTime && !notCheckedIn.length && !missingReports.length && !d.corrections.length && !d.tasks.length && !d.batches.length && !d.cases.length && <Empty>Nothing waiting. Current period is clear.</Empty>}
          </ul>
        </section>
      </div>
      </div>

      <div id="pipeline">
        <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Pipeline</p>
      <div className="grid min-w-0 gap-6 lg:grid-cols-3">
        <Panel title="Upcoming bid deadlines" href="/office/inquiries">
          {upcomingLeads.slice(0, 5).map(leadRow)}
          {upcomingBids.slice(0, 4).map((b) => { const n = daysTo(b.due_date)!; return (
            <li key={b.id} className="flex justify-between gap-3 py-2"><Link href={`/office/bids/${b.id}`} className="font-semibold text-bronze-deep underline">{b.name}</Link><span className={`whitespace-nowrap ${n <= 7 ? "font-semibold text-bronze" : ""}`}>{fmtDate(b.due_date)} · {n}d</span></li>); })}
          {!upcomingLeads.length && !upcomingBids.length && <Empty>No upcoming bid dates.</Empty>}
        </Panel>
        <Panel title="Bids in preparation" href="/office/bids?show=Pursuing">
          {d.bids.filter((b) => b.status === "Pursuing").slice(0, 6).map((b) => (
            <li key={b.id} className="flex justify-between gap-3 py-2"><Link href={`/office/bids/${b.id}`} className="font-semibold text-bronze-deep underline">{b.name}</Link><span className="num">{bidAmountsEntered(b) ? money(calc(b).total, 0) : "Not entered"}</span></li>
          ))}
          {!d.bids.some((b) => b.status === "Pursuing") && <Empty>No bids in preparation.</Empty>}
        </Panel>
        <Panel title="Submitted and awarded" href="/office/bids?show=all">
          {d.bids.filter((b) => b.status === "Submitted" || WON.includes(b.status)).slice(0, 6).map((b) => (
            <li key={b.id} className="flex justify-between gap-3 py-2"><Link href={`/office/bids/${b.id}`} className="font-semibold text-bronze-deep underline">{b.name}</Link><StatusPill status={b.status} /></li>
          ))}
          {wonLeads.slice(0, 3).map(leadRow)}
          {!d.bids.some((b) => b.status === "Submitted" || WON.includes(b.status)) && !wonLeads.length && <Empty>No submitted or awarded records yet.</Empty>}
        </Panel>
      </div>
      </div>

      <div id="field">
        <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Field desk</p>
      <FieldDesk supabase={supabase} people={d.people} jobs={d.jobs} tasks={d.tasks} openCount={d.open.length} crewTimeVisible={crewTime} booksVisible={finance} scheduleVisible={scheduleVisible} />
      </div>

      <div id="records">
        <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Safety, books, and activity</p>
      <div className="grid min-w-0 gap-6 lg:grid-cols-2">
        <section className="card min-w-0">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="h-sec">Safety records</h2>
            <Link href="/office/safety" className="text-sm font-medium text-bronze-deep underline decoration-bronze/40 underline-offset-4">Safety</Link>
          </div>
          <ul className="mt-3 divide-y divide-line text-[13px]">
            {profile.role === "executive"
              ? <li className="py-2 text-mut">Safety records are restricted to the CEO with two-factor.</li>
              : d.incidents.slice(0, 4).map((i) => <li key={i.id} className="flex justify-between py-2"><span>{i.incident_type} · {i.severity}</span><span className="text-mut">{fmtDate(i.incident_date)}</span></li>)}
            {profile.role !== "executive" && d.inspections.slice(0, 3).map((i) => <li key={i.id} className="flex justify-between py-2"><span>{i.inspection_type} inspection</span><span className="text-mut">{i.result}</span></li>)}
            {profile.role !== "executive" && !d.incidents.length && !d.inspections.length && <Empty>No safety incidents or inspections on file.</Empty>}
          </ul>
        </section>
        <section className="card">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="h-sec">Financial overview</h2>
            {finance && <Link href="/office/accounting?tab=reports" className="text-sm font-medium text-bronze-deep underline decoration-bronze/40 underline-offset-4">Reports</Link>}
          </div>
          {!finance ? <p className="mt-3 text-[14px] text-mut">Books are restricted to the CEO.</p> : (
            <ul className="mt-3 divide-y divide-line text-[13px]">
              <li className="flex justify-between py-2"><span>P&amp;L net income{plReport ? ` · ${fmtDate(plReport.period_start)} to ${fmtDate(plReport.period_end || plReport.as_of)}` : ""}</span><span className="tabular-nums">{pl.netIncome != null ? money(pl.netIncome) : plReport ? "No net income in snapshot" : "No snapshot"}</span></li>
              <li className="flex justify-between py-2"><span>Balance sheet assets{bsReport?.as_of ? ` · as of ${fmtDate(bsReport.as_of)}` : ""}</span><span className="tabular-nums">{bs.totalAssets != null ? money(bs.totalAssets) : bsReport ? "No asset total in snapshot" : "No snapshot"}</span></li>
              <li className="flex justify-between py-2"><span>Liabilities / equity</span><span className="tabular-nums">{bs.totalLiabilities != null || bs.totalEquity != null ? `${bs.totalLiabilities != null ? money(bs.totalLiabilities) : "Unavailable"} / ${bs.totalEquity != null ? money(bs.totalEquity) : "Unavailable"}` : "Unavailable"}</span></li>
              <li className="flex justify-between py-2"><span>Cash / working capital{bsReport?.as_of ? ` · ${fmtDate(bsReport.as_of)}` : ""}</span><span className="tabular-nums">{bs.cash != null || bs.workingCapital != null ? `${bs.cash != null ? money(bs.cash) : "Unavailable"} / ${bs.workingCapital != null ? money(bs.workingCapital) : "Unavailable"}` : "Unavailable"}</span></li>
              <li className="flex justify-between py-2"><span>A/R{arReport?.as_of ? ` · ${fmtDate(arReport.as_of)}` : ""}</span><span className="tabular-nums">{receivables != null ? money(receivables) : "No A/R figure"}</span></li>
              {agingConflict ? <li className="py-2 text-[13px] text-bronze-deep">{agingConflict}</li> : null}
              <li className="flex justify-between py-2"><span>A/P{apReport?.as_of ? ` · ${fmtDate(apReport.as_of)}` : ""}</span><span className="tabular-nums">{payables != null ? money(payables) : "No A/P figure"}</span></li>
              <li className="flex justify-between py-2"><span>Open vendor bills</span><span className="tabular-nums">{d.bills.length ? money(openBillBalance) : "None recorded"}</span></li>
              {[arReport, apReport, plReport, bsReport].filter(Boolean).map((r) => { const fresh = snapshotFreshness(r); return fresh.stale ? <li key={r!.report_type} className="py-2 text-bronze-deep">{r!.report_type}: {fresh.label}</li> : null; })}
              {d.payments.slice(0, 3).map((p) => <li key={p.id} className="flex justify-between py-2"><span>{p.payment_kind} · {p.direction}</span><span className="tabular-nums">{money(Number(p.amount))}</span></li>)}
              {!aal2 && <li className="py-2 text-mut">Enable two-factor to view payroll and employee compensation.</li>}
              {aal2 && d.batches.map((b) => <li key={b.id} className="py-2"><Link href="/office/payroll" className="text-bronze-deep underline">Payroll {b.doc_type}</Link> · {b.status}</li>)}
            </ul>
          )}
        </section>
        <section className="card">
          <h2 className="h-sec">Department summary</h2>
          <ul className="mt-3 divide-y divide-line text-[13px]">
            <li className="flex justify-between py-2"><span>Projects</span><span className="tabular-nums">{activeJobs.length} active</span></li>
            <li className="flex justify-between py-2"><span>Estimating</span><span className="tabular-nums">{openBids.length} open bids</span></li>
            <li className="flex justify-between py-2"><span>Field</span><span className="tabular-nums">{crewTime ? `${d.open.length} on the clock` : "Restricted"}</span></li>
            <li className="flex justify-between py-2"><span>People</span><span className="tabular-nums">{staff.length} active staff</span></li>
            <li className="flex justify-between py-2"><span>Safety</span><span className="tabular-nums">{profile.role === "executive" ? "Restricted" : `${d.incidents.length} recent incidents`}</span></li>
            <li className="flex justify-between py-2"><span>Books</span><span className="tabular-nums">{finance ? (pl.netIncome != null ? money(pl.netIncome) : "Not entered") : "Restricted"}</span></li>
          </ul>
        </section>
        <section className="card">
          <h2 className="h-sec">Recent activity</h2>
          <ol className="mt-3 space-y-3">
            {timeline.map((item) => (
              <li key={item.id} className="border-l-2 border-line pl-3">
                <Link href={item.href} className="text-[13px] font-medium text-ink hover:text-bronze-deep">{item.title}</Link>
                <div className="text-[12px] text-mut">{item.hint} · {fmtDateTime(item.at)}</div>
              </li>
            ))}
            {!timeline.length && <li className="text-[14px] text-mut">No recent activity recorded.</li>}
          </ol>
        </section>
      </div>
      </div>

      <div id="follow-up">
        <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Follow-up</p>
      <div className="grid min-w-0 gap-6 lg:grid-cols-3">
        <Panel title="Inquiries needing action" href="/office/inquiries?view=action">{needAction.slice(0, 8).map(leadRow)}{!needAction.length && <Empty>Nothing new or overdue.</Empty>}</Panel>
        <Panel title="On the clock now" href="/office/time" linkLabel="Crew time">
          {crewTime ? d.open.map((e) => (
            <li key={e.id} className="flex justify-between gap-3 py-2"><span><b>{name(e.user_id)}</b><span className="block text-[13px] text-mut">{e.job_name ?? "No job"}{e.break_started ? " · on break" : ""}</span></span><span className="whitespace-nowrap">since {fmtTime(e.clock_in)}</span></li>)) : null}
          {crewTime && !d.open.length && <Empty>Nobody is clocked in.</Empty>}
          {!crewTime && <Empty>{ATTENDANCE_RESTRICTED}</Empty>}
        </Panel>
        <Panel title="Portal requests to review" href="/office/requests">
          {newReqs.slice(0, 6).map((r) => (
            <li key={r.id} className="flex justify-between gap-3 py-2"><Link href={`/office/requests/${r.id}`} className="font-semibold text-bronze-deep underline">{r.project_name}</Link><StatusPill status={r.status} /></li>))}
          {!newReqs.length && <Empty>Nothing waiting.</Empty>}
        </Panel>
        <Panel title="Team" href="/office/people">
          {(["executive", "project_manager", "finance", "employee"] as const).map((r) => (
            <li key={r} className="flex justify-between py-2"><span>{ROLE_LABEL[r]}</span><span className="num">{d.people.filter((p) => p.role === r && isAssignableStaff(p)).length}</span></li>))}
        </Panel>
      </div>
      </div>
      </DashboardBoard>
    </div>
  );
}
