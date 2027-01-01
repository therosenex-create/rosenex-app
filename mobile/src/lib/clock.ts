import * as Location from 'expo-location';
import { supabase } from './supabase';
import type { MealStatus } from './meal';

export type Shift = {
  id: string;
  user_id: string;
  job_id: string | null;
  job_name: string | null;
  clock_in: string;
  clock_out: string | null;
  in_accuracy_m?: number | null;
  out_accuracy_m?: number | null;
  break_minutes: number;
  meal_status?: string;
  meal_minutes?: number;
  meal_premium?: boolean;
  meal_premium_reason?: string | null;
};
export type Job = { id: string; name: string; location: string | null; job_no: string | null };
export type Profile = { id: string; full_name: string | null; role: string; active: boolean };

async function uid(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error('Please sign in again.');
  return data.user.id;
}

export type PunchLocation = {
  lat: number | null;
  lng: number | null;
  acc: number | null;
  status: 'captured' | 'permission_denied' | 'unavailable' | 'failed';
};

/** Location at the moment of a punch only. Denied or slow GPS never blocks a punch. */
export async function here(): Promise<PunchLocation> {
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return { lat: null, lng: null, acc: null, status: 'permission_denied' };
    const pos = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest }),
      new Promise<null>((r) => setTimeout(() => r(null), 12000)),
    ]);
    return pos
      ? { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy ?? null, status: 'captured' }
      : { lat: null, lng: null, acc: null, status: 'failed' };
  } catch {
    return { lat: null, lng: null, acc: null, status: 'unavailable' };
  }
}

export async function getProfile(): Promise<Profile | null> {
  const id = await uid();
  const { data, error } = await supabase.from('profiles').select('id, full_name, role, active').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  return data as Profile | null;
}

export async function getJobs(): Promise<Job[]> {
  const { data, error } = await supabase.rpc('clock_jobs');
  if (error) throw new Error(error.message);
  return (data ?? []) as Job[];
}

export async function getOpenShift(): Promise<Shift | null> {
  const id = await uid();
  const { data, error } = await supabase.from('time_entries').select('*')
    .eq('user_id', id).is('clock_out', null).is('voided_at', null).maybeSingle();
  if (error) throw new Error(error.message);
  return data as Shift | null;
}

/** Shifts that started this week (Pacific weeks start Monday; the server is the authority). */
export async function getRecentShifts(since: Date): Promise<Shift[]> {
  const id = await uid();
  const { data, error } = await supabase.from('time_entries').select('*')
    .eq('user_id', id).is('voided_at', null).gte('clock_in', since.toISOString()).order('clock_in', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as Shift[];
}

export async function clockIn(job: Job | null, note?: string): Promise<void> {
  const id = await uid();
  const loc = await here();
  // clock_in is set by the database to server time; the phone's clock is never trusted.
  const { error } = await supabase.from('time_entries').insert({
    user_id: id, job_id: job?.id ?? null, job_name: job?.name ?? null,
    in_lat: loc.lat, in_lng: loc.lng, in_accuracy_m: loc.acc, in_gps_status: loc.status,
    note: note?.trim() || null, source: 'App',
  });
  if (error) throw new Error(error.code === '23505' ? "You're already clocked in." : error.message);
}

export type ClockOutAnswer = { status: MealStatus; mealStart?: Date; mealEnd?: Date; note?: string; restOk?: boolean };
export type ClockOutResult = { shift: Shift; mealSaved: boolean };

/**
 * Clock out and confirm the meal in one step (clock_out_shift in migration 0007).
 * Until 0007 is applied to the live database the function does not exist; then the
 * punch is still saved the way the web portal does it, with no meal deducted
 * (the employee is paid for the full shift), and the caller is told the meal was not saved.
 */
export async function clockOut(open: Shift, a: ClockOutAnswer): Promise<ClockOutResult> {
  // Record where the shift ended while it is still open (closed punches are read-only to employees).
  const loc = await here();
  if (loc.lat !== null) {
    const { error } = await supabase.from('time_entries').update({
      out_lat: loc.lat, out_lng: loc.lng, out_accuracy_m: loc.acc, out_gps_status: loc.status,
    }).eq('id', open.id);
    if (error) throw new Error(error.message);
  }
  const { data, error } = await supabase.rpc('clock_out_shift', {
    p_meal_status: a.status,
    p_meal_start: a.mealStart?.toISOString() ?? null,
    p_meal_end: a.mealEnd?.toISOString() ?? null,
    p_rest_ok: a.restOk !== false,
    p_note: a.note ?? null,
    p_out_lat: loc.lat,
    p_out_lng: loc.lng,
    p_out_accuracy_m: loc.acc,
    p_out_gps_status: loc.status,
  });
  if (!error) return { shift: data as Shift, mealSaved: true };
  if (/p_out_accuracy|p_out_gps_status|schema cache/i.test(error.message)) {
    const retry = await supabase.rpc('clock_out_shift', {
      p_meal_status: a.status,
      p_meal_start: a.mealStart?.toISOString() ?? null,
      p_meal_end: a.mealEnd?.toISOString() ?? null,
      p_rest_ok: a.restOk !== false,
      p_note: a.note ?? null,
      p_out_lat: loc.lat,
      p_out_lng: loc.lng,
    });
    if (!retry.error) return { shift: retry.data as Shift, mealSaved: true };
    if (retry.error.code !== 'PGRST202') throw new Error(retry.error.message);
  } else if (error.code !== 'PGRST202') throw new Error(error.message);

  // The database sets clock_out to server time.
  const { data: row, error: e2 } = await supabase.from('time_entries')
    .update({ clock_out: new Date().toISOString(), break_started: null })
    .eq('id', open.id).select('*').single();
  if (e2) throw new Error(e2.message);
  return { shift: row as Shift, mealSaved: false };
}
