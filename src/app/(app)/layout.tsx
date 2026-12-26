import { headers } from "next/headers";
import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import { FINANCE, OFFICE, getSession, homeFor, isAssignableStaff } from "@/lib/auth";
import { canReviewCrewTime } from "@/lib/crewAccess";
import type { SearchHit } from "@/components/ShellFrame";
import { loadDirectory } from "@/lib/directory";

async function requestPath() {
  const h = await headers();
  const raw = h.get("next-url") || h.get("x-invoke-path") || h.get("x-url") || "";
  if (!raw) return "";
  try {
    return raw.startsWith("http") ? new URL(raw).pathname : raw.split("?")[0];
  } catch {
    return raw.split("?")[0];
  }
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { supabase, profile } = await getSession();
  if (!supabase || !profile) redirect("/login");
  if (!profile.active || profile.access_state === "disabled") redirect("/inactive");

  const path = await requestPath();
  if (path === "/dashboard") {
    if (profile.access_state === "former") redirect("/documents");
    if (!OFFICE.includes(profile.role)) redirect(homeFor(profile.role));
  }

  const office = OFFICE.includes(profile.role) && profile.access_state !== "former";
  const finance = FINANCE.includes(profile.role);

  const notesQ = supabase.from("notifications").select("id,title,body,link,read_at,created_at").eq("user_id", profile.id).order("created_at", { ascending: false }).limit(8);
  const unreadQ = supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", profile.id).is("read_at", null);
  const assuranceQ = supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const factorsQ = supabase.auth.mfa.listFactors();

  if (!office) {
    const [{ count }, notes, assurance, factors] = await Promise.all([unreadQ, notesQ, assuranceQ, factorsQ]);
    const enrolled = (factors.data?.totp ?? []).some((f) => f.status === "verified");
    const mfa = assurance.data?.currentLevel === "aal2" ? "aal2" : enrolled ? "aal1" : "none";
    return (
      <AppShell profile={profile} unread={count ?? 0} notes={notes.data ?? []} mfa={mfa}>
        {children}
      </AppShell>
    );
  }

  const [unread, notes, jobs, leads, people, corrections, batches, cases, assurance, factors] = await Promise.all([
    unreadQ,
    notesQ,
    supabase.from("jobs").select("id,name,job_no,client,status").order("name").limit(200),
    profile.role === "finance"
      ? Promise.resolve({ data: [] as { id: string; organization: string | null; first_name: string; last_name: string; status: string }[] })
      : supabase.from("leads").select("id,organization,first_name,last_name,status").order("created_at", { ascending: false }).limit(200),
    loadDirectory(supabase).then((data) => ({ data: data.slice(0, 200) })),
    canReviewCrewTime(profile.role)
      ? supabase.from("time_corrections").select("id", { count: "exact", head: true }).eq("status", "Pending")
      : Promise.resolve({ count: null }),
    finance
      ? supabase.from("payroll_import_batches").select("id", { count: "exact", head: true }).eq("status", "Review")
      : Promise.resolve({ count: 0 }),
    finance
      ? supabase.from("dir_compliance_cases").select("id", { count: "exact", head: true }).in("status", ["Open", "Notice received", "Response filed", "Hearing"])
      : Promise.resolve({ count: 0 }),
    assuranceQ,
    factorsQ,
  ]);

  const enrolled = (factors.data?.totp ?? []).some((f) => f.status === "verified");
  const mfa = assurance.data?.currentLevel === "aal2" ? "aal2" : enrolled ? "aal1" : "none";

  const modules: SearchHit[] = [
    { id: "mod-dashboard", label: "Executive Overview", hint: "Company command center", href: "/dashboard", group: "Module" },
    { id: "mod-projects", label: "Projects", hint: "Jobs and contracts", href: "/office/projects", group: "Module" },
    ...(profile.role === "finance" ? [] : [{ id: "mod-inquiries", label: "Bids & Estimating", hint: "Inquiries and pipeline", href: "/office/inquiries", group: "Module" }]),
    { id: "mod-bids", label: "Bid Desk", hint: "Estimates and due dates", href: "/office/bids", group: "Module" },
    { id: "mod-schedule", label: "Schedule", hint: "Field operations", href: "/office/schedule", group: "Module" },
    { id: "mod-attendance", label: "Attendance", hint: "Checked in, hours, missing punches", href: "/office/attendance", group: "Module" },
    { id: "mod-time", label: "Crew time", hint: "Clock and corrections", href: "/office/time", group: "Module" },
    { id: "mod-tasks", label: "Tasks", hint: "Open work", href: "/tasks", group: "Module" },
    ...(finance ? [
      { id: "mod-accounting", label: "Accounting", hint: "Ledger, bills, reports", href: "/office/accounting", group: "Module" },
      { id: "mod-payments", label: "Payments", hint: "Receipts and disbursements", href: "/office/payments", group: "Module" },
      { id: "mod-payroll", label: "Payroll", hint: "QuickBooks documents", href: "/office/payroll", group: "Module" },
      { id: "mod-dir", label: "DIR", hint: "Registrations and cases", href: "/office/dir", group: "Module" },
    ] : []),
    { id: "mod-safety", label: "Safety", hint: "Incidents and inspections", href: "/office/safety", group: "Module" },
    { id: "mod-people", label: "People", hint: "Staff directory", href: "/office/people", group: "Module" },
    { id: "mod-docs", label: "Documents", hint: "Employee files", href: "/documents", group: "Module" },
    { id: "mod-account", label: "Settings", hint: "Profile and password", href: "/account", group: "Module" },
  ];

  const searchHits: SearchHit[] = [
    ...modules,
    ...(jobs.data ?? []).map((j) => ({ id: `job-${j.id}`, label: j.name, hint: [j.job_no, j.client, j.status].filter(Boolean).join(" · ") || "Project", href: `/projects/${j.id}`, group: "Project" })),
    ...(leads.data ?? []).map((l) => ({ id: `lead-${l.id}`, label: l.organization || `${l.first_name} ${l.last_name}`, hint: l.status, href: `/office/inquiries/${l.id}`, group: "Bid" })),
    ...((people.data ?? []) as { id: string; full_name: string | null; email: string | null; role: string; active: boolean; access_state?: string | null; employment_status?: string | null }[]).filter(isAssignableStaff).map((p) => ({
      id: `person-${p.id}`,
      label: p.full_name || p.email || "Person",
      hint: p.role,
      href: profile.role === "admin" || profile.role === "executive" ? `/office/people/${p.id}` : "/office/people",
      group: "People",
    })),
  ];

  const pending = [
    ...(canReviewCrewTime(profile.role) ? [{ label: "Time corrections", href: "/office/time", count: corrections.count ?? 0 }] : []),
    ...(finance ? [{ label: "Payroll batches in review", href: "/office/payroll", count: batches.count ?? 0 }] : []),
    ...(finance ? [{ label: "Open DIR cases", href: "/office/dir", count: cases.count ?? 0 }] : []),
  ];

  return (
    <AppShell profile={profile} unread={unread.count ?? 0} notes={notes.data ?? []} pending={pending} searchHits={searchHits} mfa={mfa}>
      {children}
    </AppShell>
  );
}
