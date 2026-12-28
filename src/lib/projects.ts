export type Project = {
  id: string; name: string; job_no: string | null; client: string | null; location: string | null; description: string | null;
  status: string; active: boolean; pm_id: string | null; super_id: string | null; contract_value: number | null; budget: number | null;
  start_date: string | null; end_date: string | null; prevailing_wage: boolean; bid_id: string | null; created_at: string; updated_at: string;
  geofence_lat?: number | null; geofence_lng?: number | null; geofence_radius_m?: number | null; geofence_label?: string | null;
};
export type Task = {
  id: string; project_id: string | null; title: string; description: string | null; assignee_id: string | null; created_by: string | null;
  due_date: string | null; priority: string; status: string; completed_at: string | null; created_at: string; updated_at: string;
};
export type DailyReport = {
  id: string; project_id: string; report_date: string; author_id: string; weather: string | null; crew_count: number | null;
  crew_hours: number | null; work_performed: string; equipment: string | null; materials: string | null; delays: string | null;
  safety: string | null; visitors: string | null; created_at: string;
};
export type ProjectFile = {
  id: string; project_id: string; daily_report_id: string | null; task_id: string | null; path: string; name: string;
  size: number | null; category: string; uploaded_by: string | null; created_at: string; description?: string | null;
};
export const PROJECT_STATUSES = ["Pre-construction", "Active", "On hold", "Complete", "Closed"];
export const TASK_STATUSES = ["To do", "In progress", "Blocked", "Done"];
export const FILE_CATEGORIES = ["Plans", "Specs", "Contract", "Submittal", "RFI", "Change order", "Permit", "Photo", "Daily report", "Other"];
export const MEMBER_ROLES = ["Foreman", "Crew", "Operator", "Laborer", "Estimator", "Project engineer", "Inspector liaison"];
export const safeFileName = (n: string) => n.replace(/[^\w.\-]+/g, "_").slice(-120);
