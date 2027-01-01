import { NextResponse } from "next/server";
import { STAFF, getSession, isOffice } from "@/lib/auth";
import { ATTENDANCE_RESTRICTED, canReviewCrewTime } from "@/lib/crewAccess";
import { isIsoDate } from "@/lib/payPeriods";
import { buildTimesheetWorkbook, loadReportInput } from "@/lib/timesheetReport";

export async function GET(request: Request) {
  const { supabase, user, profile } = await getSession();
  if (!supabase || !user || !profile || !STAFF.includes(profile.role)) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  const url = new URL(request.url);
  const from = url.searchParams.get("from") ?? "";
  const to = url.searchParams.get("to") ?? "";
  const employee = url.searchParams.get("employee") || (isOffice(profile.role) ? "all" : profile.id);
  if (!isIsoDate(from) || !isIsoDate(to) || to < from) {
    return NextResponse.json({ error: "Choose a from and to date" }, { status: 400 });
  }
  if (!isOffice(profile.role) && employee !== profile.id) {
    return NextResponse.json({ error: "You can download only your own hours" }, { status: 403 });
  }
  if (isOffice(profile.role) && employee !== profile.id && !canReviewCrewTime(profile.role)) {
    return NextResponse.json({ error: ATTENDANCE_RESTRICTED }, { status: 403 });
  }
  const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const aal2 = assurance.data?.currentLevel === "aal2";
  if (isOffice(profile.role) && employee !== profile.id && !aal2) {
    return NextResponse.json({ error: "Two-factor sign-in required" }, { status: 403 });
  }
  const payroll = ["finance", "executive", "admin"].includes(profile.role);
  const includeQboIds = payroll && aal2;
  const input = await loadReportInput(supabase, {
    from, to, employee: employee === "all" ? "all" : employee, includeQboIds, selfId: profile.id, office: isOffice(profile.role),
  });
  const bytes = buildTimesheetWorkbook(input);
  return new NextResponse(bytes, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="rosenex_hours_${from}_${to}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
