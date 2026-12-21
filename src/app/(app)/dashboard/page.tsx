import Link from "next/link";
import { OFFICE, requireRole, ROLE_LABEL, isAssignableStaff, type Profile } from "@/lib/auth";
import { calc, OPEN, WON, type Bid } from "@/lib/bid";
import { daysTo, fmtDate, fmtDateTime, fmtTime, money } from "@/lib/format";
import { serverNow, weekStart, workedMs, type Entry } from "@/lib/time";
import { OPEN_LEAD, todayKey, type Lead } from "@/lib/leads";
import type { SupabaseClient } from "@supabase/supabase-js";
import StatusPill from "@/components/StatusPill";
import { Empty, Kpi, KpiRow, Panel } from "@/components/ui";
import { approverRoles, PAYROLL_ROLES, TIME_APPROVERS, type Approval } from "@/lib/approvals";
import { FieldDesk } from "@/components/FieldDesk";

async function load(supabase: SupabaseClient) {
  const [bids, leads, reqs, open, week, lastWeek, people, jobs, tasks, sheets, approvals] = await Promise.all([
    supabase.from("bids").select("*"),
    supabase.from("leads").select("*").order("created_at", { ascending: false }).limit(500),
    supabase.from("bid_requests").select("id,project_name,status,created_at,bid_due,quote_amount").order("created_at", { ascending: false }).limit(200),
    supabase.from("time_entries").select("*").is("voided_at", null).is("clock_out", null),
    supabase.from("time_entries").select("*").is("voided_at", null).gte("clock_in", weekStart(0).toISOString()),
    supabase.from("time_entries").select("*").is("voided_at", null).gte("clock_in", weekStart(1).toISOString()).lt("clock_in", weekStart(0).toISOString()),
    supabase.from("profiles").select("id,full_name,email,role,active,access_state,employment_status"),
    supabase.from("jobs").select("id,name,active,status,pm_id,super_id,contract_value,end_date"),
    supabase.from("tasks").select("id,title,project_id,assignee_id,due_date,status").neq("status", "Done"),
    supabase.from("timesheets").select("id,user_id,week_start,status").in("status", ["Submitted", "Approved"]),
    supabase.from("approvals").select("id,kind,title,amount,requested_by,status").eq("status", "Pending"),
  ]);
  return {
    bids: (bids.data ?? []) as Bid[], leads: (leads.data ?? []) as Lead[], reqs: reqs.data ?? [],
    open: (open.data ?? []) as Entry[], week: (week.data ?? []) as Entry[], lastWeek: (lastWeek.data ?? []) as Entry[],
    people: people.data ?? [], jobs: jobs.data ?? [], tasks: tasks.data ?? [],
    sheets: sheets.data ?? [], approvals: (approvals.data ?? []) as Pick<Approval, "id" | "kind" | "title" | "amount" | "requested_by" | "status">[],
  };
}

export default async function Dashboard() {
  const { supabase, profile } = await requireRole(OFFICE);
  const d = await load(supabase);
  const now = serverNow();
  const name = (id: string | null) => { const p = d.people.find((x) => x.id === id); return p?.full_name || p?.email || "Unassigned"; };
  const hrs = (list: Entry[]) => list.reduce((t, e) => t + workedMs(e, now), 0) / 36e5;
  const openBids = d.bids.filter((b) => OPEN.includes(b.status));
  const wonBids = d.bids.filter((b) => WON.includes(b.status));
  const decided = d.bids.filter((b) => [...WON, "Lost"].includes(b.status));
  const sum = (a: Bid[]) => a.reduce((t, b) => t + calc(b).total, 0);
  const openLeads = d.leads.filter((l) => OPEN_LEAD.includes(l.status));
  const today = todayKey();
  const needAction = openLeads.filter((l) => l.status === "New" || (l.follow_up && l.follow_up <= today));
  const upcoming = openBids.filter((b) => b.due_date && (daysTo(b.due_date) ?? -1) >= 0).sort((a, b) => a.due_date!.localeCompare(b.due_date!)).slice(0, 6);
  const newReqs = d.reqs.filter((r) => ["Received", "Reviewing"].includes(r.status));

  const leadRow = (l: Lead) => (
    <li key={l.id} className="flex justify-between gap-3 py-2">
      <span><Link href={`/office/inquiries/${l.id}`} className="font-semibold text-bronze-deep underline">{l.organization || `${l.first_name} ${l.last_name}`}</Link>
        <span className="block text-[13px] text-mut">{l.project_type ?? "No type"} · {l.source} · {l.follow_up ? `follow up ${fmtDate(l.follow_up)}` : fmtDateTime(l.created_at)}</span></span>
      <StatusPill status={l.status} />
    </li>
  );
  const bidsDue = (
    <Panel title="Bids due next" href="/office/bids">
      {upcoming.map((b) => { const n = daysTo(b.due_date)!; return (
        <li key={b.id} className="flex justify-between gap-3 py-2"><Link href={`/office/bids/${b.id}`} className="font-semibold text-bronze-deep underline">{b.name}</Link><span className={`whitespace-nowrap ${n <= 7 ? "font-semibold text-bronze" : ""}`}>{fmtDate(b.due_date)} · {n}d</span></li>); })}
      {!upcoming.length && <Empty>No upcoming bid dates.</Empty>}
    </Panel>
  );
  const onClock = (
    <Panel title="On the clock now" href="/office/time" linkLabel="Crew time">
      {d.open.map((e) => (
        <li key={e.id} className="flex justify-between gap-3 py-2"><span><b>{name(e.user_id)}</b><span className="block text-[13px] text-mut">{e.job_name ?? "No job"}{e.break_started ? " · on break" : ""}</span></span><span className="whitespace-nowrap">since {fmtTime(e.clock_in)}</span></li>))}
      {!d.open.length && <Empty>Nobody is clocked in.</Empty>}
    </Panel>
  );
  const portal = (
    <Panel title="Portal requests to review" href="/office/requests">
      {newReqs.slice(0, 6).map((r) => (
        <li key={r.id} className="flex justify-between gap-3 py-2"><Link href={`/office/requests/${r.id}`} className="font-semibold text-bronze-deep underline">{r.project_name}</Link><StatusPill status={r.status} /></li>))}
      {!newReqs.length && <Empty>Nothing waiting.</Empty>}
    </Panel>
  );

  const toApprove = TIME_APPROVERS.includes(profile.role) ? d.sheets.filter((t) => t.status === "Submitted" && t.user_id !== profile.id).length : 0;
  const toLock = PAYROLL_ROLES.includes(profile.role) ? d.sheets.filter((t) => t.status === "Approved").length : 0;
  const decisions = d.approvals.filter((a) => a.requested_by !== profile.id && approverRoles(a.kind, a.amount).includes(profile.role)).length;
  const attention: [string, string][] = [
    ...(toApprove ? [[`${toApprove} timesheet${toApprove === 1 ? "" : "s"} to approve`, "/office/timesheets"] as [string, string]] : []),
    ...(decisions ? [[`${decisions} request${decisions === 1 ? "" : "s"} to decide`, "/approvals?view=waiting"] as [string, string]] : []),
    ...(toLock ? [[`${toLock} approved timesheet${toLock === 1 ? "" : "s"} for payroll`, "/office/timesheets?week=" + (d.sheets.find((t) => t.status === "Approved")?.week_start ?? "")] as [string, string]] : []),
  ];
  const header = (subtitle: string) => (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="h-page">{greeting(profile)}</h1><p className="text-mut">{ROLE_LABEL[profile.role]} dashboard · {subtitle}</p></div>
      <div className="flex flex-wrap gap-2"><Link href="/office/inquiries/new" className="btn">Log an inquiry</Link><Link href="/office/bids" className="btn-ink">Bid Desk</Link></div>
      {attention.length > 0 && (
        <div className="w-full rounded-md border border-bronze/30 bg-[#F4EDE3] px-4 py-3 text-[15px]">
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
      <div>
        {header("labor hours, awarded work and accepted quotes")}
        <KpiRow>
          <Kpi label="Crew hours this week" value={hrs(d.week).toFixed(1)} href="/office/time" />
          <Kpi label="Crew hours last week" value={hrs(d.lastWeek).toFixed(1)} href="/office/time?w=1" />
          <Kpi label="People over 40 h" value={String([...byPerson.values()].filter((h) => h > 40).length)} tone="bronze" />
          <Kpi label="Awarded contract value" value={money(sum(wonBids), 0)} />
          <Kpi label="Accepted portal quotes" value={money(accepted.reduce((t, r) => t + Number(r.quote_amount ?? 0), 0), 0)} href="/office/requests" />
          <Kpi label="Active projects" value={String(d.jobs.filter((j) => j.active).length)} href="/office/projects" />
        </KpiRow>
        <FieldDesk supabase={supabase} people={d.people} jobs={d.jobs} tasks={d.tasks} openCount={d.open.length} />
        <div className="mt-8 grid gap-6 lg:grid-cols-3">
          <Panel title="Hours by job, this week" href="/office/time" linkLabel="Export CSV">
            {[...byJob.entries()].sort((a, b) => b[1] - a[1]).map(([job, h]) => <li key={job} className="flex justify-between py-2"><span>{job}</span><span className="num">{h.toFixed(2)} h</span></li>)}
            {!byJob.size && <Empty>No hours logged this week.</Empty>}
          </Panel>
          <Panel title="Hours by person, this week">
            {[...byPerson.entries()].sort((a, b) => b[1] - a[1]).map(([id, h]) => <li key={id} className="flex justify-between py-2"><span>{name(id)}</span><span className={`num ${h > 40 ? "font-semibold text-bronze" : ""}`}>{h.toFixed(2)} h</span></li>)}
            {!byPerson.size && <Empty>No hours logged this week.</Empty>}
          </Panel>
          {onClock}
        </div>
      </div>
    );
  }

  if (profile.role === "project_manager") {
    const mine = openLeads.filter((l) => l.assigned_to === profile.id);
    const unassigned = openLeads.filter((l) => !l.assigned_to);
    return (
      <div>
        {header("your inquiries, bids and crews")}
        <KpiRow>
          <Kpi label="My open inquiries" value={String(mine.length)} href="/office/inquiries?owner=me" />
          <Kpi label="My follow-ups due" value={String(mine.filter((l) => l.follow_up && l.follow_up <= today).length)} tone="bronze" href="/office/inquiries?owner=me&view=action" />
          <Kpi label="Unassigned inquiries" value={String(unassigned.length)} href="/office/inquiries?owner=none" />
          <Kpi label="Open bids" value={String(openBids.length)} href="/office/bids" />
          <Kpi label="Active projects" value={String(d.jobs.filter((j) => j.active).length)} href="/office/projects" />
          <Kpi label="Crew on the clock" value={String(d.open.length)} href="/office/time" />
        </KpiRow>
        <FieldDesk supabase={supabase} people={d.people} jobs={d.jobs} tasks={d.tasks} openCount={d.open.length} />
        <div className="mt-8 grid gap-6 lg:grid-cols-3">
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
          {bidsDue}
          {onClock}
          <Panel title="Unassigned inquiries" href="/office/inquiries?owner=none">{unassigned.slice(0, 6).map(leadRow)}{!unassigned.length && <Empty>Everything has an owner.</Empty>}</Panel>
          {portal}
        </div>
      </div>
    );
  }

  // Executive and admin.
  const pipeline = openLeads.reduce((t, l) => t + Number(l.estimated_value ?? 0), 0) + sum(openBids);
  return (
    <div>
      {header("company pipeline, bids and field activity")}
      <KpiRow>
        <Kpi label="Inquiries needing action" value={String(needAction.length)} tone={needAction.length ? "bronze" : undefined} href="/office/inquiries?view=action" />
        <Kpi label="Open pipeline value" value={money(pipeline, 0)} href="/office/inquiries" />
        <Kpi label="Open bids" value={String(openBids.length)} href="/office/bids" />
        <Kpi label="Awarded value" value={money(sum(wonBids), 0)} />
        <Kpi label="Active projects" value={String(d.jobs.filter((j) => j.active).length)} href="/office/projects" />
        <Kpi label="Crew hours this week" value={hrs(d.week).toFixed(1)} href="/office/time" />
      </KpiRow>
      <FieldDesk supabase={supabase} people={d.people} jobs={d.jobs} tasks={d.tasks} openCount={d.open.length} />
      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        <Panel title="Inquiries needing action" href="/office/inquiries?view=action">{needAction.slice(0, 8).map(leadRow)}{!needAction.length && <Empty>Nothing new or overdue.</Empty>}</Panel>
        {bidsDue}
        {onClock}
        {portal}
        <Panel title="Pipeline by stage" href="/office/inquiries">
          {OPEN_LEAD.map((s) => { const list = openLeads.filter((l) => l.status === s); return (
            <li key={s} className="flex justify-between py-2"><Link href={`/office/inquiries?status=${s}`} className="text-bronze-deep underline">{s}</Link><span className="num">{list.length} · {money(list.reduce((t, l) => t + Number(l.estimated_value ?? 0), 0), 0)}</span></li>); })}
          <li className="flex justify-between py-2 font-semibold"><span>Bid win rate</span><span className="num">{decided.length ? `${Math.round((wonBids.length / decided.length) * 100)}% of ${decided.length} decided` : "—"}</span></li>
        </Panel>
        <Panel title="Active projects" href="/office/projects">
          {d.jobs.filter((j) => j.active).slice(0, 8).map((j) => { const late = d.tasks.filter((t) => t.project_id === j.id && t.due_date && t.due_date < today).length; return (
            <li key={j.id} className="flex justify-between gap-3 py-2"><Link href={`/projects/${j.id}`} className="font-semibold text-bronze-deep underline">{j.name}</Link><span className={`whitespace-nowrap text-[13px] ${late ? "font-semibold text-bronze" : "text-mut"}`}>{j.contract_value != null ? money(Number(j.contract_value), 0) : ""}{late ? ` · ${late} late tasks` : ""}</span></li>); })}
          {!d.jobs.some((j) => j.active) && <Empty>No active projects.</Empty>}
        </Panel>
        <Panel title="Team" href="/office/people">
          {(["executive", "project_manager", "finance", "employee"] as const).map((r) => (
            <li key={r} className="flex justify-between py-2"><span>{ROLE_LABEL[r]}</span><span className="num">{d.people.filter((p) => p.role === r && isAssignableStaff(p)).length}</span></li>))}
        </Panel>
      </div>
    </div>
  );
}

function greeting(p: Profile) {
  const first = p.full_name?.split(" ")[0];
  return first ? `Welcome, ${first}` : "Dashboard";
}
