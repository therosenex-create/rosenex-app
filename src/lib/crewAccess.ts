/** Company-wide punch review is the CEO. Project managers review assigned crew. */
export function canReviewCrewTime(role: string) {
  return role === "admin" || role === "project_manager";
}

/** Finance cannot read crew schedules. Administrators, executives, and project managers can. */
export function canSeeSchedules(role: string) {
  return role === "admin" || role === "executive" || role === "project_manager";
}

export function canCorrectPunches(role: string) {
  return role === "admin";
}

/** Jobsite GPS review and approved boundaries are the CEO with two-factor. */
export function canReviewJobsitePresence(role: string) {
  return role === "admin";
}

export const PRESENCE_RESTRICTED =
  "Jobsite presence, GPS attendance, and location discrepancies are restricted to the CEO with two-factor.";

export const ATTENDANCE_RESTRICTED =
  "Attendance data is restricted to the CEO. Checked-in status, hours, and punch records are not shown here.";

export const CREW_TIME_RESTRICTED =
  "Crew time and punch records are restricted to the CEO. Hours are not shown here.";

export const TIMESHEET_HOURS_RESTRICTED =
  "Timesheet hours are restricted to the CEO. Totals are not shown here.";

export const BOOKS_RESTRICTED = "Books are restricted to the CEO.";

export const CONFIDENTIAL_DOCS_RESTRICTED =
  "Insurance, bonds, DIR registration, tax files, policies, and other confidential company documents are restricted to the CEO.";

export const SCHEDULE_RESTRICTED = "The schedule is restricted.";

export const COMMS_RESTRICTED =
  "Communications history, including call history, is restricted to the CEO with two-factor.";

export const SAFETY_RECORDS_RESTRICTED =
  "Safety records are restricted to the CEO with two-factor.";

export const EMPLOYEE_DOC_VISIBILITY =
  "Certifications and forms are visible to office staff. Identification, contracts, onboarding packets, and personnel records are restricted to the CEO with two-factor. Employees can still see and upload their own documents. The file is not edited; a new copy replaces it.";
