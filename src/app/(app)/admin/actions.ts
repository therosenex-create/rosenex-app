"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { itemsFromTemplate } from "@/lib/bid";
import { pacificToIso } from "@/lib/time";

const admin = () => requireRole(["admin"]);
const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

// ---------- Bids ----------
export async function createBid(form: FormData) {
  const { supabase } = await admin();
  const tpl = s(form, "template") || "blank";
  const { data, error } = await supabase.from("bids").insert({
    name: tpl === "blank" ? "New bid" : s(form, "label") || "New bid", items: itemsFromTemplate(tpl),
  }).select("id").single();
  if (error) throw new Error(error.message);
  redirect(`/admin/bids/${data.id}`);
}

export async function duplicateBid(id: string) {
  const { supabase } = await admin();
  const { data: b } = await supabase.from("bids").select("*").eq("id", id).single();
  if (!b) return;
  const { id: _id, created_at: _c, updated_at: _u, request_id: _r, ...rest } = b;
  void _id; void _c; void _u; void _r;
  const { data } = await supabase.from("bids").insert({ ...rest, name: `${b.name} (copy)`, status: "Pursuing", addenda: [], checklist: {} }).select("id").single();
  if (data) redirect(`/admin/bids/${data.id}`);
}

export async function deleteBid(id: string) {
  const { supabase } = await admin();
  await supabase.from("bids").delete().eq("id", id);
  revalidatePath("/admin/bids");
  redirect("/admin/bids");
}

/** Awarded / in-progress bids become active jobs crews can clock into. */
export async function syncJobForBid(id: string) {
  const { supabase } = await admin();
  const { data: b } = await supabase.from("bids").select("id,name,location,status").eq("id", id).single();
  if (!b) return;
  const active = ["Awarded", "In progress"].includes(b.status);
  const { data: job } = await supabase.from("jobs").select("id").eq("bid_id", id).maybeSingle();
  if (job) await supabase.from("jobs").update({ name: b.name, location: b.location, active }).eq("id", job.id);
  else if (active) await supabase.from("jobs").insert({ name: b.name, location: b.location, bid_id: id });
  revalidatePath("/admin/jobs");
}

// ---------- Requests & leads ----------
export async function updateRequest(form: FormData) {
  const { supabase } = await admin();
  const id = s(form, "id");
  const amt = s(form, "quote_amount").replace(/[$,]/g, "");
  await supabase.from("bid_requests").update({
    status: s(form, "status"), quote_amount: amt ? Number(amt) : null, response: s(form, "response") || null,
  }).eq("id", id);
  revalidatePath(`/admin/requests/${id}`);
  revalidatePath("/admin/requests");
}

export async function requestToBid(form: FormData) {
  const { supabase } = await admin();
  const id = s(form, "id");
  const { data: r } = await supabase.from("bid_requests").select("*").eq("id", id).single();
  if (!r) return;
  if (r.bid_id) redirect(`/admin/bids/${r.bid_id}`);
  const { data: b } = await supabase.from("bids").insert({
    name: r.project_name, agency: r.agency, location: r.location, due_date: r.bid_due, request_id: r.id,
    notes: [r.description, r.plans_url && `Plans: ${r.plans_url}`, r.bond_required && "Bond required", r.prevailing_wage && "Prevailing wage"].filter(Boolean).join("\n"),
  }).select("id").single();
  if (!b) return;
  await supabase.from("bid_requests").update({ bid_id: b.id, status: r.status === "Received" ? "Reviewing" : r.status }).eq("id", id);
  redirect(`/admin/bids/${b.id}`);
}

export async function updateLead(form: FormData) {
  const { supabase } = await admin();
  await supabase.from("leads").update({ status: s(form, "status") }).eq("id", s(form, "id"));
  revalidatePath("/admin/requests");
}

// ---------- Jobs ----------
export async function saveJob(form: FormData) {
  const { supabase } = await admin();
  const id = s(form, "id");
  const row = { name: s(form, "name"), location: s(form, "location") || null, active: form.get("active") === "on" };
  if (!row.name) return;
  if (id) await supabase.from("jobs").update(row).eq("id", id);
  else await supabase.from("jobs").insert(row);
  revalidatePath("/admin/jobs");
}

// ---------- Team ----------
export async function setRole(form: FormData) {
  const { supabase } = await admin();
  const role = s(form, "role");
  if (!["customer", "employee", "admin"].includes(role)) return;
  await supabase.from("profiles").update({ role }).eq("id", s(form, "id"));
  revalidatePath("/admin/team");
}

// ---------- Board ----------
export async function postAnnouncement(form: FormData) {
  const { supabase } = await admin();
  const title = s(form, "title");
  if (!title) return;
  await supabase.from("announcements").insert({ title, body: s(form, "body") || null, pinned: form.get("pinned") === "on" });
  revalidatePath("/admin/board");
}
export async function deleteAnnouncement(form: FormData) {
  const { supabase } = await admin();
  await supabase.from("announcements").delete().eq("id", s(form, "id"));
  revalidatePath("/admin/board");
}

// ---------- Time ----------
export async function adminEditEntry(form: FormData) {
  const { supabase } = await admin();
  await supabase.from("time_entries").update({
    clock_in: pacificToIso(s(form, "clock_in")) ?? undefined, clock_out: pacificToIso(s(form, "clock_out")), break_minutes: Number(s(form, "break_minutes")) || 0,
  }).eq("id", s(form, "id"));
  revalidatePath("/admin/time");
}
