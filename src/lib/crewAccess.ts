/** Company-wide punch review is the CEO. Project managers review assigned crew. */
export function canReviewCrewTime(role: string) {
  return role === "admin" || role === "project_manager";
}

export const ATTENDANCE_RESTRICTED =
  "Attendance data is restricted to the CEO. Checked-in status, hours, and punch records are not shown here.";

export const CREW_TIME_RESTRICTED =
  "Crew time and punch records are restricted to the CEO. Hours are not shown here.";

export const TIMESHEET_HOURS_RESTRICTED =
  "Timesheet hours are restricted to the CEO. Totals are not shown here.";

export const BOOKS_RESTRICTED = "Books are restricted to the CEO.";

export const CONFIDENTIAL_DOCS_RESTRICTED =
  "Insurance, bonds, DIR registration, tax files, policies, and other confidential company documents are restricted to the CEO.";
