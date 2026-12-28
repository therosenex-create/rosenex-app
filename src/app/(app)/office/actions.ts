"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ADMIN, OFFICE, requireRole, type Role } from "@/lib/auth";
import { calc, itemsFromTemplate, type Bid } from "@/lib/bid";
import { pacificToIso } from "@/lib/time";
import { back } from "@/lib/flash";

const office = () => requireRole(OFFICE);
const admin = () => requireRole(ADMIN);
const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const coordOrNull = (v: string) => { const n = Number(v); return v && Number.isFinite(n) ? n : null; };

// ---------- Bids ----------
export async function createBid(form: FormData) {
  const { supabase } = await office();
  const tpl = s(form, "template") || "blank";
  const { data, error } = await supabase.from("bids").insert({
    name: tpl === "blank" ? "New bid" : s(form, "label") || "New bid", items: itemsFromTemplate(tpl),
  }).select("id").single();
  if (error) throw new Error(error.message);
  redirect(`/office/bids/${data.id}`);
}

export async function duplicateBid(id: string) {
  const { supabase } = await office();
  const { data: b } = await supabase.from("bids").select("*").eq("id", id).single();
  if (!b) return;
  const { id: _id, created_at: _c, updated_at: _u, request_id: _r, ...rest } = b;
  void _id; void _c; void _u; void _r;
  const { data } = await supabase.from("bids").insert({ ...rest, name: `${b.name} (copy)`, status: "Pursuing", addenda: [], checklist: {} }).select("id").single();
  if (data) redirect(`/office/bids/${data.id}`);
}

export async function deleteBid(id: string) {
  const { supabase } = await office();
  await supabase.from("bids").delete().eq("id", id);
  revalidatePath("/office/bids");
  redirect("/office/bids");
}

/** Awarded / in-progress bids become projects crews can clock into. */
export async function syncJobForBid(id: string) {
  const { supabase } = await office();
  const { data: b } = await supabase.from("bids").select("*").eq("id", id).single();
  if (!b) return;
  const won = ["Awarded", "In progress"].includes(b.status);
  const status = b.status === "Complete" ? "Complete" : won ? "Active" : null;
  const { data: jobs } = await supabase.from("jobs").select("id").eq("bid_id", id).limit(2);
  const job = jobs?.[0];
  if (job) {
    await supabase.from("jobs").update({ name: b.name, location: b.location, ...(status ? { status } : { status: "On hold" }) }).eq("id", job.id);
  } else if (won) {
    const entered = (b as Bid).items?.some((item) => Number(item.qty) && Number(item.cost));
    await supabase.from("jobs").insert({
      name: b.name, location: b.location, bid_id: id, client: b.agency, job_no: b.bid_no, status: "Active",
      contract_value: entered ? Math.round(calc(b as Bid).total * 100) / 100 : null,
    });
  }
  revalidatePath("/office/projects");
}

// ---------- Requests & leads ----------
export async function updateRequest(form: FormData) {
  const { supabase } = await office();
  const id = s(form, "id");
  const amt = s(form, "quote_amount").replace(/[$,]/g, "");
  await supabase.from("bid_requests").update({
    status: s(form, "status"), quote_amount: amt ? Number(amt) : null, response: s(form, "response") || null,
  }).eq("id", id);
  revalidatePath(`/office/requests/${id}`);
  revalidatePath("/office/requests");
  revalidatePath("/dashboard");
}

export async function requestToBid(form: FormData) {
  const { supabase } = await office();
  const id = s(form, "id");
  const { data: r } = await supabase.from("bid_requests").select("*").eq("id", id).single();
  if (!r) return;
  if (r.bid_id) redirect(`/office/bids/${r.bid_id}`);
  const { data: b } = await supabase.from("bids").insert({
    name: r.project_name, agency: r.agency, location: r.location, due_date: r.bid_due, request_id: r.id,
    notes: [r.description, r.plans_url && `Plans: ${r.plans_url}`, r.bond_required && "Bond required", r.prevailing_wage && "Prevailing wage"].filter(Boolean).join("\n"),
  }).select("id").single();
  if (!b) return;
  await supabase.from("bid_requests").update({ bid_id: b.id, status: r.status === "Received" ? "Reviewing" : r.status }).eq("id", id);
  redirect(`/office/bids/${b.id}`);
}

// ---------- Time ----------
export async function adminEditEntry(form: FormData) {
  // Punches are never edited in place: admin_correct_punch() voids the original and adds a replacement.
  const { supabase } = await requireRole(["admin"]);
  const w = s(form, "w");
  const reason = s(form, "reason");
  if (reason.length < 3) back(`/office/time?w=${w}`, "error", "Say why the punch is being corrected.");
  const clockIn = pacificToIso(s(form, "clock_in")), clockOut = pacificToIso(s(form, "clock_out"));
  if (!clockIn || !clockOut) back(`/office/time?w=${w}`, "error", "Enter both clock-in and clock-out.");
  const { error } = await supabase.rpc("admin_correct_punch", {
    p_entry: s(form, "id"), p_clock_in: clockIn, p_clock_out: clockOut,
    p_break_minutes: Number(s(form, "break_minutes")) || 0, p_reason: reason,
  });
  if (error) back(`/office/time?w=${w}`, "error", error.message);
  revalidatePath("/office/time");
  back(`/office/time?w=${w}`, "ok", "Punch corrected. The original is kept and marked void, and a replacement punch was added.");
}

export async function excludePunch(form: FormData) {
  const { supabase } = await requireRole(["admin"]);
  const w = s(form, "w");
  const { error } = await supabase.rpc("exclude_time_entry", { p_entry: s(form, "id"), p_reason: s(form, "reason") });
  if (error) back(`/office/time?w=${w}`, "error", error.message);
  revalidatePath("/office/time");
  revalidatePath("/office/attendance");
  back(`/office/time?w=${w}`, "ok", "Punch excluded from hours. The original record is preserved.");
}

export async function restorePunchHours(form: FormData) {
  const { supabase } = await requireRole(["admin"]);
  const w = s(form, "w");
  const { error } = await supabase.rpc("restore_time_entry_hours", { p_entry: s(form, "id"), p_reason: s(form, "reason") });
  if (error) back(`/office/time?w=${w}`, "error", error.message);
  revalidatePath("/office/time");
  back(`/office/time?w=${w}`, "ok", "Punch restored to hours. The exclusion remains in the audit trail.");
}

export async function addPunch(form: FormData) {
  const { supabase } = await requireRole(["admin"]);
  const w = s(form, "w");
  const clockIn = pacificToIso(s(form, "clock_in")), clockOut = pacificToIso(s(form, "clock_out"));
  if (!s(form, "user_id") || !clockIn || !clockOut) back(`/office/time?w=${w}`, "error", "Pick the employee and enter both clock-in and clock-out.");
  if (clockOut! <= clockIn!) back(`/office/time?w=${w}`, "error", "Clock-out must be after clock-in.");
  const jobId = s(form, "job_id") || null;
  const { data: job } = jobId ? await supabase.from("jobs").select("name").eq("id", jobId).maybeSingle() : { data: null };
  const { error } = await supabase.from("time_entries").insert({
    user_id: s(form, "user_id"), job_id: jobId, job_name: job?.name ?? null, clock_in: clockIn, clock_out: clockOut,
    break_minutes: Number(s(form, "break_minutes")) || 0, note: s(form, "note") || "Added by office",
    source: "Office",
    in_lat: coordOrNull(s(form, "in_lat")), in_lng: coordOrNull(s(form, "in_lng")),
    out_lat: coordOrNull(s(form, "out_lat")), out_lng: coordOrNull(s(form, "out_lng")),
    in_gps_status: s(form, "in_lat") ? "captured" : null, out_gps_status: s(form, "out_lat") ? "captured" : null,
  });
  if (error) back(`/office/time?w=${w}`, "error", error.message);
  revalidatePath("/office/time");
  back(`/office/time?w=${w}`, "ok", "Missing punch added.");
}

// ---------- Inquiries ----------
const LEAD_STATUSES = ["New", "Contacted", "Qualified", "Quoting", "Won", "Lost", "Closed"];
const PRIORITIES = ["Low", "Normal", "High", "Urgent"];
const SOURCES = ["Website", "rosenex.co", "App", "Phone", "Email", "Referral", "Plan room", "Other"];
const numOrNull = (v: string) => { const n = Number(v.replace(/[$,\s]/g, "")); return v && Number.isFinite(n) ? n : null; };

export async function createInquiry(form: FormData) {
  const { supabase, profile } = await office();
  const row = {
    first_name: s(form, "first_name"), last_name: s(form, "last_name") || "-", email: s(form, "email").toLowerCase(),
    phone: s(form, "phone") || null, organization: s(form, "organization") || null, project_type: s(form, "project_type") || null,
    description: s(form, "description"), location: s(form, "location") || null, bid_due: s(form, "bid_due") || null,
    estimated_value: numOrNull(s(form, "estimated_value")),
    source: SOURCES.includes(s(form, "source")) ? s(form, "source") : "Phone",
    assigned_to: s(form, "assigned_to") || profile.id,
  };
  if (!row.first_name || !row.email || !row.description) throw new Error("Name, email and description are required.");
  const { data, error } = await supabase.from("leads").insert(row).select("id").single();
  if (error) throw new Error(error.message);
  redirect(`/office/inquiries/${data.id}`);
}

export async function updateInquiry(form: FormData) {
  const { supabase } = await office();
  const id = s(form, "id");
  const patch: Record<string, unknown> = {};
  if (LEAD_STATUSES.includes(s(form, "status"))) patch.status = s(form, "status");
  if (PRIORITIES.includes(s(form, "priority"))) patch.priority = s(form, "priority");
  if (form.has("assigned_to")) patch.assigned_to = s(form, "assigned_to") || null;
  if (form.has("follow_up")) patch.follow_up = s(form, "follow_up") || null;
  if (form.has("bid_due")) patch.bid_due = s(form, "bid_due") || null;
  if (form.has("estimated_value")) patch.estimated_value = numOrNull(s(form, "estimated_value"));
  if (form.has("location")) patch.location = s(form, "location") || null;
  const { error } = await supabase.from("leads").update(patch).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath(`/office/inquiries/${id}`);
  revalidatePath("/office/inquiries");
  revalidatePath("/dashboard");
}

export async function addInquiryNote(form: FormData) {
  const { supabase, profile } = await office();
  const id = s(form, "id");
  const body = s(form, "body");
  const kind = ["note", "call", "email", "meeting"].includes(s(form, "kind")) ? s(form, "kind") : "note";
  if (!body) return;
  const { error } = await supabase.from("lead_activity").insert({ lead_id: id, author_id: profile.id, kind, body });
  if (error) throw new Error(error.message);
  revalidatePath(`/office/inquiries/${id}`);
}

export async function inquiryToBid(form: FormData) {
  const { supabase, profile } = await office();
  const id = s(form, "id");
  const { data: l } = await supabase.from("leads").select("*").eq("id", id).single();
  if (!l) return;
  if (l.bid_id) redirect(`/office/bids/${l.bid_id}`);
  const { data: b, error } = await supabase.from("bids").insert({
    name: l.organization ? `${l.organization}: ${l.project_type ?? "Project"}` : `${l.first_name} ${l.last_name}: ${l.project_type ?? "Project"}`,
    agency: l.organization, location: l.location, due_date: l.bid_due, estimator: profile.full_name,
    notes: [l.description, `Contact: ${l.first_name} ${l.last_name}, ${l.email}${l.phone ? `, ${l.phone}` : ""}`].join("\n"),
  }).select("id").single();
  if (error || !b) throw new Error(error?.message ?? "Couldn't create the bid.");
  await supabase.from("leads").update({ bid_id: b.id, status: ["New", "Contacted", "Qualified"].includes(l.status) ? "Quoting" : l.status }).eq("id", id);
  await supabase.from("lead_activity").insert({ lead_id: id, author_id: profile.id, kind: "note", body: "Bid Desk estimate started." });
  redirect(`/office/bids/${b.id}`);
}

export async function deleteInquiry(form: FormData) {
  const { supabase } = await admin();
  await supabase.from("leads").delete().eq("id", s(form, "id"));
  revalidatePath("/office/inquiries");
  redirect("/office/inquiries");
}

// ---------- People ----------
const STAFF_ROLES: Role[] = ["employee", "project_manager", "finance", "executive", "admin"];

export async function inviteStaff(form: FormData) {
  const { supabase } = await admin();
  const email = s(form, "email").toLowerCase();
  const role = s(form, "role") as Role;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !STAFF_ROLES.includes(role)) throw new Error("Enter a valid email and role.");
  const { error } = await supabase.from("staff_invites").insert({ email, role, full_name: s(form, "full_name") || null, title: s(form, "title") || null });
  if (error) throw new Error(error.code === "23505" ? "That email already has an open invitation." : error.message);
  revalidatePath("/office/people");
}

export async function revokeInvite(form: FormData) {
  const { supabase } = await admin();
  await supabase.from("staff_invites").delete().eq("id", s(form, "id")).is("accepted_at", null);
  revalidatePath("/office/people");
}

export async function saveStaffProfile(form: FormData) {
  const { supabase } = await admin();
  const id = s(form, "id");
  const role = s(form, "role") as Role;
  const patch: Record<string, unknown> = {
    full_name: s(form, "full_name") || null, title: s(form, "title") || null, trade: s(form, "trade") || null,
    phone: s(form, "phone") || null, hire_date: s(form, "hire_date") || null, staff_notes: s(form, "staff_notes") || null,
    emergency_contact: s(form, "emergency_contact") || null, emergency_phone: s(form, "emergency_phone") || null,
    active: form.get("active") === "on",
  };
  if ([...STAFF_ROLES, "customer"].includes(role)) patch.role = role;
  const { error } = await supabase.from("profiles").update(patch).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/office/people");
  revalidatePath(`/office/people/${id}`);
}

// ---------- Board ----------
export async function postAnnouncement(form: FormData) {
  const { supabase } = await admin();
  const title = s(form, "title");
  if (!title) return;
  await supabase.from("announcements").insert({ title, body: s(form, "body") || null, pinned: form.get("pinned") === "on" });
  revalidatePath("/board");
}
export async function deleteAnnouncement(form: FormData) {
  const { supabase } = await admin();
  await supabase.from("announcements").delete().eq("id", s(form, "id"));
  revalidatePath("/board");
}

export async function publishShift(form: FormData) {
  const { supabase } = await office();
  const row = {
    user_id: s(form, "user_id"), project_id: s(form, "project_id"), work_date: s(form, "work_date"),
    start_time: s(form, "start_time"), end_time: s(form, "end_time"), notes: s(form, "notes") || null,
    published_at: form.get("published") === "on" ? new Date().toISOString() : null,
  };
  const withReport = { ...row, report_time: s(form, "report_time") || row.start_time };
  let { error } = await supabase.from("schedules").insert(withReport);
  if (error && /report_time/.test(error.message)) ({ error } = await supabase.from("schedules").insert(row));
  if (error) back("/office/schedule", "error", error.message);
  revalidatePath("/office/schedule");
  back("/office/schedule", "ok", "Shift saved.");
}

export async function setWorkerClass(form: FormData) {
  const { supabase } = await admin();
  const { error } = await supabase.from("profiles").update({ worker_class: s(form, "worker_class") }).eq("id", s(form, "id"));
  if (error) back(`/office/people/${s(form, "id")}`, "error", error.message);
  revalidatePath(`/office/people/${s(form, "id")}`);
  back(`/office/people/${s(form, "id")}`, "ok", "Tax status saved. W-2 employees see pay statements, W-2s and their W-4. Contractors see W-9 and 1099.");
}

export async function releaseEmployee(form: FormData) {
  const { supabase } = await admin();
  const { error } = await supabase.rpc("deactivate_employee", { p_user: s(form, "id"), p_last_day: s(form, "last_day") });
  if (error) back(`/office/people/${s(form, "id")}`, "error", error.message);
  revalidatePath("/office/people");
  back(`/office/people/${s(form, "id")}`, "ok", "They can still sign in, but only for their own pay and tax documents.");
}

export async function disableEmployee(form: FormData) {
  const { supabase } = await admin();
  const { error } = await supabase.rpc("disable_account", { p_user: s(form, "id") });
  if (error) back(`/office/people/${s(form, "id")}`, "error", error.message);
  revalidatePath("/office/people");
  back(`/office/people/${s(form, "id")}`, "ok", "Sign-in is fully locked, including documents.");
}

export async function decideCorrection(form: FormData) {
  const { supabase } = await office();
  const approve = form.get("approve") === "yes";
  const { data, error } = await supabase.rpc("review_time_correction", {
    p_id: s(form, "id"), p_approve: approve, p_note: s(form, "note") || null,
  });
  const w = s(form, "w");
  const to = w ? `/office/time?w=${w}` : "/office/time";
  if (error) back(to, "error", error.message);
  revalidatePath("/office/time");
  if (!approve) back(to, "ok", "Correction declined. The original punch was not changed.");
  const decided = (Array.isArray(data) ? data[0] : data) as { result_entry_id?: string | null } | null;
  if (!decided?.result_entry_id) {
    back(to, "error", "The correction was marked decided, but no replacement punch was created.");
  }
  back(to, "ok", "Correction approved. The original punch is kept and marked void, and a replacement punch was added.");
}

export async function reviewReport(form: FormData) {
  const id = s(form, "project_id");
  const rid = s(form, "id");
  const { supabase } = await office();
  const { error } = await supabase.rpc("review_daily_report", { p_id: rid, p_status: s(form, "status"), p_note: s(form, "note") || null });
  if (error) back(`/projects/${id}/reports/${rid}`, "error", error.message);
  revalidatePath(`/projects/${id}/reports/${rid}`);
  back(`/projects/${id}/reports/${rid}`, "ok", "Report updated.");
}
