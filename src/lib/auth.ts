import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Role = "customer" | "employee" | "project_manager" | "finance" | "executive" | "admin";
export type Profile = {
  id: string; role: Role; active: boolean; full_name: string | null; company: string | null; phone: string | null; email: string | null;
  title: string | null; trade: string | null; hire_date: string | null; emergency_contact: string | null; emergency_phone: string | null;
  staff_notes: string | null; created_at: string;
  /** Set by migration 0008. Missing until that file is applied. */
  access_state?: "staff" | "former" | "disabled";
  worker_class?: "w2" | "contractor";
  employment_status?: string | null;
};

/** Current staff who can still be assigned work. Former employees stay on People and Documents. */
export function isAssignableStaff(p: { active?: boolean | null; access_state?: string | null; employment_status?: string | null }) {
  if (p.active === false) return false;
  if (p.access_state === "former" || p.access_state === "disabled") return false;
  if (p.employment_status === "Former" || p.employment_status === "Terminated") return false;
  return true;
}

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Administrator", executive: "Executive", project_manager: "Project manager", finance: "Finance", employee: "Field employee", customer: "Customer",
};

/** Full control of people, roles and settings. */
export const ADMIN: Role[] = ["admin", "executive"];
/** Office staff: estimating, inquiries, jobs, crew time. */
export const OFFICE: Role[] = ["admin", "executive", "project_manager", "finance"];
/** Books, payments, and DIR case files. Field employees and customers stay out. */
export const FINANCE: Role[] = ["admin", "executive", "finance"];
/** Everyone who works for Rosenex. */
export const STAFF: Role[] = [...OFFICE, "employee"];
export const EVERYONE: Role[] = [...STAFF, "customer"];

export async function getSession() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return { supabase: null, user: null, profile: null };
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { supabase, user: null, profile: null };
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", data.user.id).single<Profile>();
  return { supabase, user: data.user, profile };
}

/** Use at the top of every protected page and server action. */
export async function sessionAal2(supabase: { auth: { mfa: { getAuthenticatorAssuranceLevel: () => Promise<{ data: { currentLevel?: string | null } | null }> } } }) {
  const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return assurance.data?.currentLevel === "aal2";
}

export async function requireRole(roles: Role[], opts?: { skipMfa?: boolean }) {
  const { supabase, user, profile } = await getSession();
  if (!supabase || !user || !profile) redirect("/login");
  if (!profile.active || profile.access_state === "disabled") redirect("/inactive");
  if (profile.access_state === "former") redirect("/documents");
  if (!roles.includes(profile.role)) redirect(homeFor(profile.role));
  if (!opts?.skipMfa && OFFICE.includes(profile.role) && !(await sessionAal2(supabase))) {
    redirect("/account?mfa=required");
  }
  return { supabase, user, profile };
}

export function homeFor(role: Role) {
  if (role === "customer") return "/portal";
  if (role === "employee") return "/mobile";
  return "/dashboard";
}

export const isFinanceRole = (r: Role) => FINANCE.includes(r);

export const isAdmin = (r: Role) => ADMIN.includes(r);
export const isOffice = (r: Role) => OFFICE.includes(r);
