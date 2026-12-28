"use server";
import { revalidatePath } from "next/cache";
import { STAFF, requireRole } from "@/lib/auth";
import { pacificToIso } from "@/lib/time";
import type { MealStatus } from "@/lib/meal";

const coord = (v: FormDataEntryValue | null) => {
  const n = parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : null;
};
const gpsStatus = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "");
  return s === "captured" || s === "permission_denied" || s === "unavailable" || s === "failed" ? s : null;
};

export async function clockIn(form: FormData) {
  const { supabase, profile } = await requireRole(STAFF, { skipMfa: true });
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
    in_accuracy_m: coord(form.get("acc")), in_gps_status: gpsStatus(form.get("gps_status")), source: "Web",
  });
  if (error) throw new Error(error.code === "23505" ? "You're already clocked in." : error.message);
  revalidatePath("/crew");
}

async function openShift() {
  const ctx = await requireRole(STAFF, { skipMfa: true });
  const { data } = await ctx.supabase.from("time_entries_effective").select("*").eq("user_id", ctx.profile.id).is("clock_out", null).maybeSingle();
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
  const note = String(form.get("note") ?? "");
  const mealStatus = (String(form.get("meal_status") ?? "") || "Not required") as MealStatus;
  const mealStart = String(form.get("meal_start") ?? "");
  const mealEnd = String(form.get("meal_end") ?? "");
  const restOk = form.get("rest_ok") !== "no";
  const meal = {
    p_meal_status: mealStatus,
    p_meal_start: mealStatus === "Taken at another time" && mealStart ? pacificToIso(mealStart) : null,
    p_meal_end: mealStatus === "Taken at another time" && mealEnd ? pacificToIso(mealEnd) : null,
    p_rest_ok: restOk,
    p_note: note || shift.note || null,
  };
  let { error } = await supabase.rpc("clock_out_shift", {
    ...meal, p_out_lat: coord(form.get("lat")), p_out_lng: coord(form.get("lng")),
    p_out_accuracy_m: coord(form.get("acc")), p_out_gps_status: gpsStatus(form.get("gps_status")),
  });
  if (error && /p_out_accuracy|p_out_gps_status|schema cache/i.test(error.message)) {
    ({ error } = await supabase.rpc("clock_out_shift", {
      ...meal, p_out_lat: coord(form.get("lat")), p_out_lng: coord(form.get("lng")),
    }));
  }
  if (error && /p_out_lat|p_out_lng|schema cache/i.test(error.message)) {
    ({ error } = await supabase.rpc("clock_out_shift", meal));
  }
  if (error) throw new Error(error.message);
  revalidatePath("/crew");
}

export async function requestCorrection(form: FormData) {
  const { supabase, profile } = await requireRole(STAFF, { skipMfa: true });
  const kind = String(form.get("kind") ?? "");
  const reason = String(form.get("reason") ?? "").trim();
  const day = String(form.get("day") ?? "");
  const start = String(form.get("start") ?? "");
  const end = String(form.get("end") ?? "");
  const timeEntryId = String(form.get("time_entry_id") ?? "") || null;
  const breakMinutes = String(form.get("break_minutes") ?? "").trim();
  if (reason.length < 3) throw new Error("Say what was wrong, in a sentence.");
  if (kind !== "Missing punch" && !timeEntryId) throw new Error("Choose the punch that needs correcting.");
  if (kind === "Missed break" && (breakMinutes === "" || Number(breakMinutes) < 0 || !Number.isFinite(Number(breakMinutes)))) {
    throw new Error("Enter the break minutes that should have been recorded.");
  }
  if (timeEntryId) {
    const { data: punch } = await supabase.from("time_entries").select("id,user_id,voided_at").eq("id", timeEntryId).maybeSingle();
    if (!punch || punch.user_id !== profile.id) throw new Error("Choose one of your own punches.");
    if (punch.voided_at) throw new Error("That punch was already replaced by a correction.");
  }
  const { error } = await supabase.from("time_corrections").insert({
    time_entry_id: timeEntryId,
    kind,
    requested_clock_in: day && start ? pacificToIso(`${day}T${start}`) : null,
    requested_clock_out: day && end ? pacificToIso(`${day}T${end}`) : null,
    requested_job_id: String(form.get("job_id") ?? "") || null,
    requested_break_minutes: kind === "Missed break" ? Math.round(Number(breakMinutes)) : null,
    reason,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/crew");
  revalidatePath("/crew/correction");
  revalidatePath("/office/time");
}
