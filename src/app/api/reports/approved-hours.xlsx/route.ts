import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { isIsoDate } from "@/lib/payPeriods";
import { buildApprovedHoursSheet, loadReportInput } from "@/lib/timesheetReport";
import { buildXlsx } from "@/lib/xlsx";

export async function GET(request: Request) {
  const { supabase, user, profile } = await getSession();
  if (!supabase || !user || !profile || !["finance", "executive", "admin"].includes(profile.role)) {
    return NextResponse.json({ error: "Payroll officers only" }, { status: 403 });
  }
  const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance.data?.currentLevel !== "aal2") {
    return NextResponse.json({ error: "Two-factor sign-in required" }, { status: 403 });
  }
  const url = new URL(request.url);
  const from = url.searchParams.get("from") ?? "";
  const to = url.searchParams.get("to") ?? "";
  if (!isIsoDate(from) || !isIsoDate(to) || to < from) {
    return NextResponse.json({ error: "Choose a from and to date" }, { status: 400 });
  }
  const { data: review } = await supabase.from("pay_period_reviews").select("status,export_sha256").eq("period_start", from).eq("period_end", to).maybeSingle();
  if (!review || review.status !== "Approved") {
    return NextResponse.json({ error: "Approve the pay period before downloading the QuickBooks hours file" }, { status: 409 });
  }
  const input = await loadReportInput(supabase, {
    from, to, employee: "all", includeQboIds: true, selfId: profile.id, office: true,
  });
  const bytes = buildXlsx([
    buildApprovedHoursSheet(input),
    { name: "About", rows: [
      ["Hours only", "Accounting enters these approved hours in QuickBooks Online Payroll."],
      ["Pay", "Wages, taxes, and net pay are calculated only in QuickBooks."],
      ["Period", `${from} to ${to}`],
      ["Approved file hash", review.export_sha256 ?? ""],
    ] },
  ]);
  return new NextResponse(bytes, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="rosenex_approved_hours_${from}_${to}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
