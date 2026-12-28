"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { FINANCE, OFFICE, STAFF, requireRole } from "@/lib/auth";
import { PROJECT_STATUSES, MEMBER_ROLES, TASK_STATUSES } from "@/lib/projects";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const money = (v: string) => { const n = Number(v.replace(/[$,\s]/g, "")); return v && Number.isFinite(n) ? n : null; };
const PRIORITIES = ["Low", "Normal", "High", "Urgent"];

function projectFields(form: FormData, books: boolean) {
  return {
    name: s(form, "name"), job_no: s(form, "job_no") || null, client: s(form, "client") || null, location: s(form, "location") || null,
    description: s(form, "description") || null, status: PROJECT_STATUSES.includes(s(form, "status")) ? s(form, "status") : "Active",
    pm_id: s(form, "pm_id") || null, super_id: s(form, "super_id") || null,
    ...(books ? { contract_value: money(s(form, "contract_value")), budget: money(s(form, "budget")) } : {}),
    start_date: s(form, "start_date") || null, end_date: s(form, "end_date") || null, prevailing_wage: form.get("prevailing_wage") === "on",
  };
}

export async function createProject(form: FormData) {
  const { supabase, profile } = await requireRole(OFFICE);
  const row = projectFields(form, FINANCE.includes(profile.role));
  if (!row.name) throw new Error("Project name is required.");
  const { data, error } = await supabase.from("jobs").insert(row).select("id").single();
  if (error) throw new Error(error.message);
  redirect(`/projects/${data.id}`);
}

export async function saveProjectGeofence(form: FormData) {
  const { supabase, profile } = await requireRole(["admin"]);
  if (profile.role !== "admin") throw new Error("Only the CEO can set an approved jobsite boundary.");
  const id = s(form, "id");
  const clear = form.get("clear") === "yes";
  const lat = s(form, "geofence_lat");
  const lng = s(form, "geofence_lng");
  const radius = s(form, "geofence_radius_m");
  const label = s(form, "geofence_label");
  const { error } = await supabase.rpc("save_project_geofence", {
    p_project: id,
    p_lat: clear || !lat ? null : Number(lat),
    p_lng: clear || !lng ? null : Number(lng),
    p_radius_m: clear || !radius ? null : Number(radius),
    p_label: label || null,
  });
  if (error) throw new Error(error.message);
  revalidatePath(`/projects/${id}`);
  revalidatePath("/office/attendance");
}

export async function saveProject(form: FormData) {
  const { supabase, profile } = await requireRole(OFFICE);
  const id = s(form, "id");
  const row = projectFields(form, FINANCE.includes(profile.role));
  if (!row.name) throw new Error("Project name is required.");
  const { error } = await supabase.from("jobs").update(row).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath(`/projects/${id}`);
  revalidatePath("/office/projects");
}

export async function addMember(form: FormData) {
  const { supabase } = await requireRole(STAFF);
  const project_id = s(form, "project_id");
  const role = MEMBER_ROLES.includes(s(form, "role")) ? s(form, "role") : "Crew";
  const { error } = await supabase.from("project_members").upsert({ project_id, user_id: s(form, "user_id"), role });
  if (error) throw new Error(error.message.includes("row-level") ? "Only the project's PM, superintendent or an executive can change the team." : error.message);
  revalidatePath(`/projects/${project_id}`);
}

export async function removeMember(form: FormData) {
  const { supabase } = await requireRole(STAFF);
  const project_id = s(form, "project_id");
  await supabase.from("project_members").delete().eq("project_id", project_id).eq("user_id", s(form, "user_id"));
  revalidatePath(`/projects/${project_id}`);
}

// ---------- Tasks ----------
export async function createTask(form: FormData) {
  const { supabase, profile } = await requireRole(STAFF);
  const project_id = s(form, "project_id") || null;
  const row = {
    project_id, title: s(form, "title"), description: s(form, "description") || null,
    assignee_id: s(form, "assignee_id") || null, due_date: s(form, "due_date") || null,
    priority: PRIORITIES.includes(s(form, "priority")) ? s(form, "priority") : "Normal", created_by: profile.id,
  };
  if (!row.title) throw new Error("Give the task a title.");
  const { error } = await supabase.from("tasks").insert(row);
  if (error) throw new Error(error.message.includes("row-level") ? "You can only add tasks on projects you're on, or for yourself." : error.message);
  if (project_id) revalidatePath(`/projects/${project_id}`);
  revalidatePath("/tasks");
  revalidatePath("/crew");
}

export async function setTaskStatus(form: FormData) {
  const { supabase } = await requireRole(STAFF);
  const id = s(form, "id");
  if (!TASK_STATUSES.includes(s(form, "status"))) return;
  const { data, error } = await supabase.from("tasks").update({ status: s(form, "status") }).eq("id", id).select("project_id").maybeSingle();
  if (error) throw new Error(error.message);
  if (data?.project_id) revalidatePath(`/projects/${data.project_id}`);
  revalidatePath(`/tasks/${id}`);
  revalidatePath("/tasks");
  revalidatePath("/crew");
}

export async function saveTask(form: FormData) {
  const { supabase } = await requireRole(STAFF);
  const id = s(form, "id");
  const { error } = await supabase.from("tasks").update({
    title: s(form, "title"), description: s(form, "description") || null, assignee_id: s(form, "assignee_id") || null,
    due_date: s(form, "due_date") || null, priority: PRIORITIES.includes(s(form, "priority")) ? s(form, "priority") : "Normal",
    status: TASK_STATUSES.includes(s(form, "status")) ? s(form, "status") : "To do",
  }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath(`/tasks/${id}`);
  revalidatePath("/tasks");
}

export async function deleteTask(form: FormData) {
  const { supabase } = await requireRole(STAFF);
  const { data } = await supabase.from("tasks").delete().eq("id", s(form, "id")).select("project_id").maybeSingle();
  revalidatePath("/tasks");
  redirect(data?.project_id ? `/projects/${data.project_id}?tab=tasks` : "/tasks");
}

export async function addTaskComment(form: FormData) {
  const { supabase, profile } = await requireRole(STAFF);
  const id = s(form, "task_id");
  const body = s(form, "body");
  if (!body) return;
  const { error } = await supabase.from("task_comments").insert({ task_id: id, author_id: profile.id, body });
  if (error) throw new Error(error.message);
  revalidatePath(`/tasks/${id}`);
}

// ---------- Daily reports ----------
export type ReportState = { id?: string; error?: string };

export async function createDailyReport(_p: ReportState, form: FormData): Promise<ReportState> {
  const { supabase, profile } = await requireRole(STAFF);
  const int = (k: string) => { const n = parseInt(s(form, k), 10); return Number.isFinite(n) ? n : null; };
  const num = (k: string) => { const n = Number(s(form, k)); return s(form, k) && Number.isFinite(n) ? n : null; };
  const row = {
    project_id: s(form, "project_id"), report_date: s(form, "report_date") || undefined, author_id: profile.id,
    weather: s(form, "weather") || null, crew_count: int("crew_count"), crew_hours: num("crew_hours"),
    work_performed: s(form, "work_performed"), equipment: s(form, "equipment") || null, materials: s(form, "materials") || null,
    delays: s(form, "delays") || null, safety: s(form, "safety") || null, visitors: s(form, "visitors") || null,
  };
  if (!row.work_performed) return { error: "Describe the work performed." };
  const { data, error } = await supabase.from("daily_reports").insert(row).select("id").single();
  if (error) return { error: error.message.includes("row-level") ? "You're not on this project's team." : error.message };
  revalidatePath(`/projects/${row.project_id}`);
  return { id: data.id };
}

// ---------- Files ----------
export async function deleteFile(form: FormData) {
  const { supabase } = await requireRole(STAFF);
  const id = s(form, "id");
  const { data: f } = await supabase.from("project_files").select("project_id,path").eq("id", id).maybeSingle();
  if (!f) return;
  const { error } = await supabase.from("project_files").delete().eq("id", id);
  if (error) throw new Error(error.message);
  await supabase.storage.from("project-files").remove([f.path]);
  revalidatePath(`/projects/${f.project_id}`);
}
