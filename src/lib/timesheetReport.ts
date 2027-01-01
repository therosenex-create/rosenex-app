import type { SupabaseClient } from "@supabase/supabase-js";
import { daysOf } from "@/lib/approvals";
import { periodOtSplit } from "@/lib/overtime";
import { dayKey, pacificStamp, workedMs, type Entry } from "@/lib/time";
import { buildXlsx, type Sheet } from "@/lib/xlsx";
import { loadDirectory } from "@/lib/directory";

export type ReportPerson = {
  id: string; full_name: string | null; email: string | null; employee_no?: string | null; qbo_employee_id?: string | null; role: string;
};
export type ReportJob = { id: string; name: string; job_no: string | null; location: string | null };
export type ReportPunch = Entry & {
  meal_status?: string | null; meal_premium?: boolean | null; meal_start?: string | null; meal_end?: string | null;
  source?: string | null; voided_at?: string | null; void_reason?: string | null; replaces_entry_id?: string | null;
};
export type ReportCorrection = {
  id: string; user_id: string; time_entry_id: string | null; kind: string; reason: string; status: string;
  requested_clock_in: string | null; requested_clock_out: string | null; reviewed_by: string | null; reviewed_at: string | null;
  review_note: string | null; result_entry_id: string | null; created_at: string;
};
export type ReportBreak = { id: string; user_id: string; time_entry_id: string; kind: string; started_at: string; ended_at: string | null; source: string };
export type ReportException = { kind: string; user_id: string; work_date: string; entry_id: string | null; detail: string };
export type ReportSheet = { user_id: string; week_start: string; status: string };

export type ReportInput = {
  from: string;
  to: string;
  generatedAt: string;
  includeQboIds: boolean;
  people: ReportPerson[];
  jobs: ReportJob[];
  punches: ReportPunch[];
  voided: ReportPunch[];
  corrections: ReportCorrection[];
  breaks: ReportBreak[];
  exceptions: ReportException[];
  timesheets: ReportSheet[];
  employeeFilter: string | "all";
};

const hours = (e: ReportPunch, now: number) => workedMs(e, now) / 36e5;
const nameOf = (people: ReportPerson[], id: string) => {
  const p = people.find((x) => x.id === id);
  return p?.full_name || p?.email || "Unknown";
};

function eachDate(from: string, to: string) {
  const out: string[] = [];
  const [y, m, d] = from.split("-").map(Number);
  const cur = new Date(Date.UTC(y, m - 1, d));
  const end = to;
  while (cur.toISOString().slice(0, 10) <= end) {
    out.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

function mondaysOverlapping(from: string, to: string) {
  const dates = eachDate(from, to);
  const set = new Set<string>();
  for (const date of dates) {
    const [y, m, d] = date.split("-").map(Number);
    const utc = new Date(Date.UTC(y, m - 1, d));
    utc.setUTCDate(utc.getUTCDate() - ((utc.getUTCDay() + 6) % 7));
    set.add(utc.toISOString().slice(0, 10));
  }
  return [...set].sort();
}

export function buildTimesheetSheets(input: ReportInput, now = Date.now()): Sheet[] {
  const people = input.people.filter((p) => input.employeeFilter === "all" || p.id === input.employeeFilter);
  const punches = input.punches.filter((e) => !e.voided_at && (input.employeeFilter === "all" || e.user_id === input.employeeFilter));
  const jobs = new Map(input.jobs.map((j) => [j.id, j]));
  const dates = eachDate(input.from, input.to);

  const summary: (string | number)[][] = [[
    "Employee", "Employee ID", ...(input.includeQboIds ? ["QuickBooks ID"] : []),
    "Regular hours", "OT hours 1.5x", "DT hours 2x", "Total hours", "Meal premium flags", "Missing punches", "Corrections", "Timesheet status",
  ]];
  const daily: (string | number)[][] = [[
    "Employee", "Employee ID", "Date", "Project name", "Project number", "Job location", "Check-in", "Check-out",
    "Break minutes", "Meal minutes", "Paid hours", "Meal status", "Source", "Note",
  ]];
  const weekly: (string | number)[][] = [[
    "Employee", "Employee ID", "Week start", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun", "Regular", "OT 1.5x", "DT 2x", "Total",
  ]];
  const projects: (string | number)[][] = [["Project number", "Project name", "Employee", "Employee ID", "Hours"]];
  const meals: (string | number)[][] = [["Employee", "Date", "Kind", "Start", "End", "Minutes", "Meal status", "Premium flag", "Source"]];
  const missing: (string | number)[][] = [["Kind", "Employee", "Date", "Detail"]];
  const history: (string | number)[][] = [[
    "Employee", "Kind", "Status", "Reason", "Requested in", "Requested out", "Requested at", "Decided by", "Decided at", "Review note", "Original punch", "Replacement punch",
  ]];

  const projectHours = new Map<string, number>();

  for (const person of people) {
    const mine = punches.filter((e) => e.user_id === person.id);
    if (!mine.length && input.employeeFilter === "all" && person.role === "customer") continue;
    const perDate = dates.map((date) => ({
      date,
      hours: mine.filter((e) => dayKey(e.clock_in) === date).reduce((t, e) => t + hours(e, now), 0),
    }));
    const split = periodOtSplit(perDate);
    const total = perDate.reduce((t, d) => t + d.hours, 0);
    const missingCount = input.exceptions.filter((x) => x.user_id === person.id && ["Open shift", "Missing clock-out", "Scheduled, no punch"].includes(x.kind)).length;
    const corrCount = input.corrections.filter((c) => c.user_id === person.id).length;
    const sheetStatus = input.timesheets.filter((t) => t.user_id === person.id).map((t) => `${t.week_start}:${t.status}`).join("; ") || "None";
    if (mine.length || input.employeeFilter !== "all") {
      summary.push([
        person.full_name || person.email || "Unknown",
        person.employee_no ?? "",
        ...(input.includeQboIds ? [person.qbo_employee_id ?? ""] : []),
        Number(split.regular.toFixed(2)), Number(split.overtime.toFixed(2)), Number(split.double.toFixed(2)), Number(total.toFixed(2)),
        mine.filter((e) => e.meal_premium).length, missingCount, corrCount, sheetStatus,
      ]);
    }

    for (const e of mine) {
      const job = e.job_id ? jobs.get(e.job_id) : undefined;
      daily.push([
        person.full_name || person.email || "Unknown", person.employee_no ?? "", dayKey(e.clock_in),
        e.job_name ?? job?.name ?? "", job?.job_no ?? "", job?.location ?? "",
        pacificStamp(e.clock_in), pacificStamp(e.clock_out), e.break_minutes, e.meal_minutes ?? 0, Number(hours(e, now).toFixed(2)),
        e.meal_status ?? "", e.source ?? "", e.note ?? "",
      ]);
      const key = `${e.job_id ?? "none"}|${person.id}`;
      projectHours.set(key, (projectHours.get(key) ?? 0) + hours(e, now));
      meals.push([
        person.full_name || person.email || "Unknown", dayKey(e.clock_in), "Meal",
        pacificStamp(e.meal_start), pacificStamp(e.meal_end), e.meal_minutes ?? 0, e.meal_status ?? "", e.meal_premium ? "Yes" : "No", e.source ?? "",
      ]);
    }

    for (const monday of mondaysOverlapping(input.from, input.to)) {
      const weekDays = daysOf(monday);
      const perDay = weekDays.map((d) => mine.filter((e) => dayKey(e.clock_in) === d).reduce((t, e) => t + hours(e, now), 0));
      if (!perDay.some((h) => h > 0)) continue;
      const weekSplit = periodOtSplit(weekDays.map((date, i) => ({ date, hours: perDay[i] })));
      weekly.push([
        person.full_name || person.email || "Unknown", person.employee_no ?? "", monday,
        ...perDay.map((h) => Number(h.toFixed(2))),
        weekSplit.regular, weekSplit.overtime, weekSplit.double, Number(perDay.reduce((a, b) => a + b, 0).toFixed(2)),
      ]);
    }
  }

  for (const [key, h] of projectHours) {
    const [jobId, userId] = key.split("|");
    const job = jobId !== "none" ? jobs.get(jobId) : undefined;
    const person = people.find((p) => p.id === userId);
    projects.push([job?.job_no ?? "", job?.name ?? "No job", person?.full_name || person?.email || "Unknown", person?.employee_no ?? "", Number(h.toFixed(2))]);
  }

  for (const b of input.breaks.filter((x) => input.employeeFilter === "all" || x.user_id === input.employeeFilter)) {
    const mins = b.ended_at ? Math.round((new Date(b.ended_at).getTime() - new Date(b.started_at).getTime()) / 60000) : "";
    meals.push([nameOf(input.people, b.user_id), dayKey(b.started_at), b.kind, pacificStamp(b.started_at), pacificStamp(b.ended_at), mins, "", "", b.source]);
  }

  for (const x of input.exceptions.filter((e) => input.employeeFilter === "all" || e.user_id === input.employeeFilter)) {
    missing.push([x.kind, nameOf(input.people, x.user_id), x.work_date, x.detail]);
  }

  for (const c of input.corrections.filter((x) => input.employeeFilter === "all" || x.user_id === input.employeeFilter)) {
    history.push([
      nameOf(input.people, c.user_id), c.kind, c.status, c.reason, pacificStamp(c.requested_clock_in), pacificStamp(c.requested_clock_out),
      pacificStamp(c.created_at), c.reviewed_by ? nameOf(input.people, c.reviewed_by) : "", pacificStamp(c.reviewed_at), c.review_note ?? "",
      c.time_entry_id ?? "", c.result_entry_id ?? "",
    ]);
  }

  const sheets: Sheet[] = [
    { name: "Summary", rows: summary },
    { name: "Daily detail", rows: daily },
    { name: "Weekly", rows: weekly },
  ];

  const individual = input.employeeFilter === "all" ? people.filter((p) => punches.some((e) => e.user_id === p.id)) : people;
  for (const person of individual) {
    const rows: (string | number)[][] = [["Date", "Project", "Check-in", "Check-out", "Paid hours", "Meal status", "Note"]];
    for (const e of punches.filter((x) => x.user_id === person.id)) {
      rows.push([dayKey(e.clock_in), e.job_name ?? "", pacificStamp(e.clock_in), pacificStamp(e.clock_out), Number(hours(e, now).toFixed(2)), e.meal_status ?? "", e.note ?? ""]);
    }
    sheets.push({ name: (person.full_name || person.email || "Employee").slice(0, 31), rows });
  }

  sheets.push(
    { name: "Project allocation", rows: projects },
    { name: "Breaks and meals", rows: meals },
    { name: "Missing punches", rows: missing },
    { name: "Correction history", rows: history },
    { name: "About", rows: [
      ["Timezone", "America/Los_Angeles"],
      ["Period start", input.from],
      ["Period end", input.to],
      ["Employee filter", input.employeeFilter],
      ["Hours only", "Pay is calculated in QuickBooks Online Payroll."],
      ["Punches", "Voided punches are excluded from hours and listed only in correction history."],
    ] },
  );
  return sheets;
}

export function buildTimesheetWorkbook(input: ReportInput, now = Date.now()) {
  return buildXlsx(buildTimesheetSheets(input, now));
}

export function buildApprovedHoursWorkbook(input: ReportInput, now = Date.now()) {
  return buildXlsx([
    buildApprovedHoursSheet(input, now),
    { name: "About", rows: [
      ["Hours only", "Accounting enters these approved hours in QuickBooks Online Payroll."],
      ["Pay", "Wages, taxes, and net pay are calculated only in QuickBooks."],
      ["Period start", input.from],
      ["Period end", input.to],
      ["Timezone", "America/Los_Angeles"],
    ] },
  ]);
}

export function buildApprovedHoursSheet(input: ReportInput, now = Date.now()): Sheet {
  const rows: (string | number)[][] = [[
    "Employee", "Employee ID", "QuickBooks ID", "Period start", "Period end", "Pay type", "Hours",
  ]];
  const people = input.people.filter((p) => input.employeeFilter === "all" || p.id === input.employeeFilter);
  const punches = input.punches.filter((e) => !e.voided_at);
  const dates = eachDate(input.from, input.to);
  for (const person of people) {
    const mine = punches.filter((e) => e.user_id === person.id);
    if (!mine.length) continue;
    const perDate = dates.map((date) => ({
      date,
      hours: mine.filter((e) => dayKey(e.clock_in) === date).reduce((t, e) => t + hours(e, now), 0),
    }));
    const split = periodOtSplit(perDate);
    rows.push([person.full_name || person.email || "Unknown", person.employee_no ?? "", person.qbo_employee_id ?? "", input.from, input.to, "Regular", split.regular]);
    rows.push([person.full_name || person.email || "Unknown", person.employee_no ?? "", person.qbo_employee_id ?? "", input.from, input.to, "OT", split.overtime]);
    rows.push([person.full_name || person.email || "Unknown", person.employee_no ?? "", person.qbo_employee_id ?? "", input.from, input.to, "DT", split.double]);
  }
  rows.push([]);
  rows.push(["Hours only. Accounting enters these hours in QuickBooks Online Payroll. This file does not calculate pay."]);
  return { name: "Approved hours", rows };
}

export async function loadReportInput(
  supabase: SupabaseClient,
  opts: { from: string; to: string; employee: string | "all"; includeQboIds: boolean; selfId: string; office: boolean },
): Promise<ReportInput> {
  const fromIso = new Date(opts.from + "T00:00:00-08:00").toISOString();
  const toIso = new Date(opts.to + "T23:59:59-08:00").toISOString();
  const employee = opts.office ? opts.employee : opts.selfId;
  let punchQ = supabase.from("time_entries").select("*").gte("clock_in", fromIso).lte("clock_in", toIso).order("clock_in");
  if (employee !== "all") punchQ = punchQ.eq("user_id", employee);
  const peopleQ = opts.includeQboIds
    ? supabase.from("profiles").select("id,full_name,email,employee_no,qbo_employee_id,role").neq("role", "customer")
    : opts.office
      ? loadDirectory(supabase).then((data) => ({ data }))
      : supabase.from("profiles").select("id,full_name,email,employee_no,qbo_employee_id,role").eq("id", opts.selfId);
  const [{ data: punches }, { data: people }, { data: jobs }, { data: corrections }, { data: breaks }, { data: timesheets }, exceptions, exclusions] = await Promise.all([
    punchQ,
    peopleQ,
    supabase.from("jobs").select("id,name,job_no,location"),
    supabase.from("time_corrections").select("id,user_id,time_entry_id,kind,reason,status,requested_clock_in,requested_clock_out,reviewed_by,reviewed_at,review_note,result_entry_id,created_at"),
    supabase.from("break_entries").select("id,user_id,time_entry_id,kind,started_at,ended_at,source"),
    supabase.from("timesheets").select("user_id,week_start,status"),
    supabase.rpc("attendance_exceptions", { p_from: opts.from, p_to: opts.to }),
    supabase.from("time_entry_exclusions").select("entry_id").is("restored_at", null),
  ]);
  const excluded = new Set((exclusions.data ?? []).map((r) => r.entry_id as string));
  const all = ((punches ?? []) as ReportPunch[]).map((e) => ({ ...e, excluded_from_hours: excluded.has(e.id) }));
  let exceptionRows = (exceptions.data ?? []) as ReportException[];
  if (exceptions.error) {
    exceptionRows = all.filter((e) => !e.voided_at && !e.clock_out).map((e) => ({
      kind: "Missing clock-out", user_id: e.user_id, work_date: dayKey(e.clock_in), entry_id: e.id, detail: "Open punch",
    }));
  }
  return {
    from: opts.from,
    to: opts.to,
    generatedAt: new Date().toLocaleString("en-US", { timeZone: "America/Los_Angeles" }),
    includeQboIds: opts.includeQboIds,
    people: (people ?? []) as ReportPerson[],
    jobs: (jobs ?? []) as ReportJob[],
    punches: all.filter((e) => !e.voided_at && !excluded.has(e.id)),
    voided: all.filter((e) => e.voided_at),
    corrections: ((corrections ?? []) as ReportCorrection[]).filter((c) => employee === "all" || c.user_id === employee),
    breaks: ((breaks ?? []) as ReportBreak[]).filter((b) => employee === "all" || b.user_id === employee),
    exceptions: exceptionRows.filter((x) => employee === "all" || x.user_id === employee),
    timesheets: (timesheets ?? []) as ReportSheet[],
    employeeFilter: employee,
  };
}
