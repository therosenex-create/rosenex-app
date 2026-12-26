import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { PAYROLL_ROLES } from "@/lib/approvals";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { dayKey } from "@/lib/time";
import { defaultPeriod, isIsoDate, type PayPeriodChoice } from "@/lib/payPeriods";
import Flash from "@/components/Flash";
import HoursDownload from "@/components/HoursDownload";
import PayrollMfa from "@/app/(app)/office/payroll/PayrollMfa";
import { approvePeriod, resolveFinding, runReview } from "./actions";
import { loadDirectory } from "@/lib/directory";

export default async function HoursReviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase, profile } = await requireRole(PAYROLL_ROLES);
  const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const aal2 = assurance.data?.currentLevel === "aal2";
  const today = dayKey(new Date());
  const choices = ((await supabase.rpc("list_pay_period_choices")).data ?? []) as PayPeriodChoice[];
  const { data: recentPunches } = await supabase.from("time_entries").select("clock_in").is("voided_at", null).order("clock_in", { ascending: false }).limit(400);
  const punchDays = [...new Set((recentPunches ?? []).map((e) => dayKey(e.clock_in)))];
  const fallback = defaultPeriod(choices, today, punchDays);
  const from = typeof sp.from === "string" && isIsoDate(sp.from) ? sp.from : fallback.period_start;
  const to = typeof sp.to === "string" && isIsoDate(sp.to) ? sp.to : fallback.period_end;

  if (!aal2) {
    return (
      <div>
        <h1 className="h-page">Hours review</h1>
        <p className="mt-1 text-mut">QuickBooks Online Payroll is the system of record. This review checks hours only. Two-factor sign-in is required.</p>
        <PayrollMfa />
      </div>
    );
  }

  const [{ data: findings }, { data: review }, { data: people }] = await Promise.all([
    supabase.from("attendance_review_findings").select("*").eq("period_start", from).eq("period_end", to).order("created_at", { ascending: false }),
    supabase.from("pay_period_reviews").select("*").eq("period_start", from).eq("period_end", to).maybeSingle(),
    loadDirectory(supabase).then((data) => ({ data })),
  ]);
  const name = (id: string | null) => { const p = (people ?? []).find((x) => x.id === id); return p?.full_name || p?.email || "—"; };
  const openHigh = (findings ?? []).filter((f) => f.status === "Open" && f.severity === "High").length;
  const approved = review?.status === "Approved";

  return (
    <div>
      <Link href={`/office/attendance?from=${from}&to=${to}`} className="text-sm font-semibold text-bronze-deep">← Attendance</Link>
      <h1 className="h-page mt-2">Hours review</h1>
      <p className="mt-1 text-mut">Findings only. This review never edits punches, never approves timesheets, and never calculates pay. Management approval is required before the QuickBooks hours file.</p>
      <Flash sp={sp} />
      <p className="mt-3 text-[15px]">{fmtDate(from)} to {fmtDate(to)} · {review?.status ?? "Not reviewed"}{review?.approved_at ? ` · approved ${fmtDateTime(review.approved_at)}` : ""}</p>
      <p className="text-[13px] text-mut">Signed in as {profile.full_name || profile.email}. You cannot resolve a finding about your own hours.</p>

      <div className="mt-5 flex flex-wrap gap-2">
        <form action={runReview}><input type="hidden" name="from" value={from} /><input type="hidden" name="to" value={to} /><button className="btn-ink">Run hours review</button></form>
        <HoursDownload from={from} to={to} />
        {approved && <a className="btn-bronze" href={`/api/reports/approved-hours.xlsx?from=${from}&to=${to}`}>Download approved hours for QuickBooks</a>}
      </div>

      <form action={approvePeriod} className="card mt-5 flex flex-wrap items-end gap-3">
        <input type="hidden" name="from" value={from} /><input type="hidden" name="to" value={to} />
        <label className="label min-w-[240px] flex-1">Approval note<input name="note" className="input" maxLength={500} /></label>
        <button className="btn-bronze" disabled={openHigh > 0}>{approved ? "Re-approve period" : "Approve hours for QuickBooks handoff"}</button>
      </form>
      {openHigh > 0 && <p className="mt-2 text-sm font-semibold text-bronze">{openHigh} high-severity finding{openHigh === 1 ? "" : "s"} must be resolved or explained through a correction first.</p>}
      <p className="mt-2 text-[13px] text-mut">Approval records who approved, when, and the SHA-256 of the hours workbook. Accounting enters the hours in QuickBooks. This app does not write to QuickBooks.</p>

      <h2 className="h-sec mt-8">Findings</h2>
      <div className="mt-3 space-y-2">
        {(findings ?? []).map((f) => (
          <div key={f.id} className="card">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <b>{f.severity} · {f.status}</b>
              <span className="text-[13px] text-mut">{name(f.user_id)}</span>
            </div>
            <p className="mt-1 text-[15px]">{f.finding}</p>
            {f.suggested_action && <p className="mt-1 text-[13px] text-mut">{f.suggested_action}</p>}
            {f.status === "Open" && f.user_id !== profile.id && (
              <form action={resolveFinding} className="mt-3 flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={f.id} /><input type="hidden" name="from" value={from} /><input type="hidden" name="to" value={to} />
                <input name="note" placeholder="How this was cleared" className="input min-w-[200px]" />
                <button className="btn">Mark resolved</button>
              </form>
            )}
          </div>
        ))}
        {!findings?.length && <p className="text-mut">No findings yet. Run the hours review for this period.</p>}
      </div>
    </div>
  );
}
