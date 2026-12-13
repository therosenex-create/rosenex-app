"use server";
import { revalidatePath } from "next/cache";
import { STAFF, requireRole } from "@/lib/auth";

const coord = (v: FormDataEntryValue | null) => {
  const n = parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : null;
};

export async function clockIn(form: FormData) {
  const { supabase, profile } = await requireRole(STAFF);
  const jobId = String(form.get("job_id") ?? "") || null;
  let jobName: string | null = null;
  if (jobId) {
    const { data: open } = await supabase.rpc("clock_jobs");
    const job = (open ?? []).find((j: { id: string }) => j.id === jobId);
    if (!job) throw new Error("That project is not open for time entry.");
    jobName = job.name;
  }
  const { error } = await supabase.from("time_entries").insert({
    user_id: profile.id, job_id: jobId, job_name: jobName, note: String(form.get("note") ?? "") || null,
    in_lat: coord(form.get("lat")), in_lng: coord(form.get("lng")),
  });
  if (error) throw new Error(error.code === "23505" ? "You're already clocked in." : error.message);
  revalidatePath("/crew");
}

async function openShift() {
  const ctx = await requireRole(STAFF);
  const { data } = await ctx.supabase.from("time_entries").select("*").eq("user_id", ctx.profile.id).is("clock_out", null).is("voided_at", null).maybeSingle();
  return { ...ctx, shift: data };
}

export async function toggleBreak() {
  const { supabase, shift } = await openShift();
  if (!shift) return;
  if (shift.break_started) {
    const mins = Math.round((Date.now() - new Date(shift.break_started).getTime()) / 60000);
    await supabase.from("time_entries").update({ break_started: null, break_minutes: shift.break_minutes + mins }).eq("id", shift.id);
  } else {
    await supabase.from("time_entries").update({ break_started: new Date().toISOString() }).eq("id", shift.id);
  }
  revalidatePath("/crew");
}

export async function clockOut(form: FormData) {
  const { supabase, shift } = await openShift();
  if (!shift) return;
  const now = new Date();
  const extra = shift.break_started ? Math.round((now.getTime() - new Date(shift.break_started).getTime()) / 60000) : 0;
  const note = String(form.get("note") ?? "");
  await supabase.from("time_entries").update({
    clock_out: now.toISOString(), break_started: null, break_minutes: shift.break_minutes + extra,
    note: note || shift.note, out_lat: coord(form.get("lat")), out_lng: coord(form.get("lng")),
  }).eq("id", shift.id);
  revalidatePath("/crew");
}
