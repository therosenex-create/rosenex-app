import { File } from 'expo-file-system';
import { Linking } from 'react-native';
import { supabase } from './supabase';
import { pacificDate, pacificWeekStart } from './meal';
import { consentFor, CONSENT_TEXT, visibleDocs, type PayDoc, type WorkerClass } from './documents';
import { syncPhotos } from './photos';
import { syncPunches } from './offline';
import { DocRowSavedError, employeeDocFileName, employeeDocPath, syncDocs, type DocUpload, type PersonalDocCategory } from './employeeDocs';
import { loadQueue, saveQueue, type ReportDraft } from './queueStore';

export type CrewProfile = {
  id: string;
  full_name: string | null;
  role: string;
  active: boolean;
  phone: string | null;
  access_state: 'staff' | 'former' | 'disabled';
  worker_class: WorkerClass;
};

export async function loadProfile(userId: string): Promise<CrewProfile | null> {
  const full = await supabase.from('profiles').select('id, full_name, role, active, phone, access_state, worker_class').eq('id', userId).maybeSingle();
  if (!full.error && full.data) {
    const row = full.data as CrewProfile;
    return { ...row, access_state: row.access_state ?? 'staff', worker_class: row.worker_class ?? 'w2' };
  }
  const basic = await supabase.from('profiles').select('id, full_name, role, active, phone').eq('id', userId).maybeSingle();
  if (basic.error || !basic.data) return null;
  return { ...(basic.data as Omit<CrewProfile, 'access_state' | 'worker_class'>), access_state: 'staff', worker_class: 'w2' };
}

export type Assignment = {
  id: string;
  work_date: string;
  report_time: string;
  start_time: string;
  end_time: string;
  notes: string | null;
  project_id: string | null;
  project_name: string | null;
  job_no: string | null;
  address: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  contact_role: string | null;
};

export async function loadSchedule(from: string, to: string): Promise<Assignment[]> {
  const rpc = await supabase.rpc('my_schedule', { p_from: from, p_to: to });
  if (!rpc.error) return (rpc.data ?? []) as Assignment[];
  const { data, error } = await supabase.from('schedules').select('id, work_date, start_time, end_time, report_time, notes, project_id')
    .gte('work_date', from).lte('work_date', to).not('published_at', 'is', null).order('work_date');
  if (error) throw new Error(error.message);
  return (data ?? []).map((s) => ({
    id: s.id, work_date: s.work_date, report_time: s.report_time ?? s.start_time, start_time: s.start_time, end_time: s.end_time,
    notes: s.notes, project_id: s.project_id, project_name: null, job_no: null, address: null, contact_name: null, contact_phone: null, contact_role: null,
  }));
}

export type JobSite = { id: string; name: string; job_no: string | null; location: string | null };

export async function loadJobSites(): Promise<JobSite[]> {
  const rpc = await supabase.rpc('my_job_sites');
  if (!rpc.error) return (rpc.data ?? []) as JobSite[];
  const { data, error } = await supabase.from('jobs').select('id, name, job_no, location').eq('active', true).order('name');
  if (error) throw new Error(error.message);
  return (data ?? []) as JobSite[];
}

export type FieldTask = { id: string; title: string; project_id: string | null; due_date: string | null; status: string; priority: string };

export async function loadMyTasks(): Promise<FieldTask[]> {
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return [];
  const { data, error } = await supabase.from('tasks').select('id, title, project_id, due_date, status, priority')
    .eq('assignee_id', user.user.id).neq('status', 'Done').order('due_date', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as FieldTask[];
}

export type FieldReport = {
  id: string; project_id: string; report_date: string; work_performed: string; delays: string | null;
  safety: string | null; materials: string | null; equipment: string | null; status: string; review_note: string | null;
};

export async function loadMyReports(): Promise<FieldReport[]> {
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return [];
  const { data, error } = await supabase.from('daily_reports')
    .select('id, project_id, report_date, work_performed, delays, safety, materials, equipment, status, review_note')
    .eq('author_id', user.user.id).order('report_date', { ascending: false }).limit(30);
  if (error) throw new Error(error.message);
  return (data ?? []) as FieldReport[];
}

export async function saveReport(draft: ReportDraft): Promise<void> {
  const { error } = await supabase.from('daily_reports').insert({
    id: draft.id, project_id: draft.projectId, report_date: draft.reportDate, work_performed: draft.work,
    delays: draft.delays || null, safety: draft.issues || null, materials: draft.materials || null, equipment: draft.equipment || null,
    status: 'Submitted', submitted_at: new Date().toISOString(),
  });
  if (error && !/duplicate key/i.test(error.message)) throw new Error(error.message);
}

export async function uploadPhoto(item: { projectId: string; reportId: string; uri: string; name: string; description: string; takenAt: string }): Promise<void> {
  const path = `${item.projectId}/photos/${item.reportId}/${item.name}`;
  let body: ArrayBuffer;
  try {
    body = await new File(item.uri).arrayBuffer();
  } catch {
    const res = await fetch(item.uri);
    body = await res.arrayBuffer();
  }
  const up = await supabase.storage.from('project-files').upload(path, body, { contentType: 'image/jpeg', upsert: false });
  if (up.error && !/already exists/i.test(up.error.message)) throw new Error(up.error.message);
  const { error } = await supabase.from('project_files').insert({
    project_id: item.projectId, daily_report_id: item.reportId, path, name: item.name,
    category: 'Photo', description: item.description || null, size: body.byteLength,
  });
  if (error && !/duplicate key/i.test(error.message)) throw new Error(error.message);
}

export async function syncQueued(): Promise<string[]> {
  const q = await loadQueue();
  const notes: string[] = [];
  const reports: ReportDraft[] = [];
  for (const draft of q.reports) {
    try {
      await saveReport(draft);
    } catch (e) {
      reports.push(draft);
      notes.push(e instanceof Error ? e.message : String(e));
    }
  }
  const waiting = new Set(reports.map((d) => d.id));
  const photos = q.photos.filter((p) => !waiting.has(p.reportId));
  const held = q.photos.filter((p) => waiting.has(p.reportId));
  const punches = await syncPunches(q.punches, {
    async recordShift(item) {
      const { error } = await supabase.rpc('record_offline_shift', {
        p_client_id: item.clientId, p_job_id: item.jobId, p_clock_in: item.clockIn, p_clock_out: item.clockOut,
        p_in_lat: item.inLat, p_in_lng: item.inLng, p_out_lat: item.outLat, p_out_lng: item.outLng,
        p_in_accuracy_m: item.inAcc, p_out_accuracy_m: item.outAcc,
        p_in_gps_status: item.inStatus, p_out_gps_status: item.outStatus,
        p_job_name: item.jobName, p_meal_status: item.meal?.status ?? null,
        p_meal_start: item.meal?.mealStart ?? null, p_meal_end: item.meal?.mealEnd ?? null, p_note: item.meal?.note ?? null,
      });
      if (error?.code === 'PGRST202') {
        const fallback = await supabase.rpc('record_offline_punch', {
          p_client_id: item.clientId, p_job_id: item.jobId, p_clock_in: item.clockIn, p_clock_out: item.clockOut,
          p_in_lat: item.inLat, p_in_lng: item.inLng, p_out_lat: item.outLat, p_out_lng: item.outLng,
        });
        if (fallback.error) throw new Error(fallback.error.message);
        return;
      }
      if (error && /p_in_accuracy|p_out_accuracy|p_in_gps_status|schema cache/i.test(error.message)) {
        const retry = await supabase.rpc('record_offline_shift', {
          p_client_id: item.clientId, p_job_id: item.jobId, p_clock_in: item.clockIn, p_clock_out: item.clockOut,
          p_in_lat: item.inLat, p_in_lng: item.inLng, p_out_lat: item.outLat, p_out_lng: item.outLng,
          p_job_name: item.jobName, p_meal_status: item.meal?.status ?? null,
          p_meal_start: item.meal?.mealStart ?? null, p_meal_end: item.meal?.mealEnd ?? null, p_note: item.meal?.note ?? null,
        });
        if (retry.error) throw new Error(retry.error.message);
        return;
      }
      if (error) throw new Error(error.message);
    },
    async closeShift(item) {
      const { error } = await supabase.rpc('close_shift_offline', {
        p_entry: item.entryId, p_clock_out: item.clockOut, p_out_lat: item.outLat, p_out_lng: item.outLng,
        p_out_accuracy_m: item.outAcc, p_out_gps_status: item.outStatus,
        p_meal_status: item.meal?.status ?? null, p_meal_start: item.meal?.mealStart ?? null,
        p_meal_end: item.meal?.mealEnd ?? null, p_note: item.meal?.note ?? null,
      });
      if (error) throw new Error(error.message);
    },
  });
  notes.push(...punches.errors);
  const photoResult = await syncPhotos(photos, async (item) => uploadPhoto(item));
  notes.push(...photoResult.errors);
  const { data: user } = await supabase.auth.getUser();
  const userId = user.user?.id;
  const docResult = userId
    ? await syncDocs(q.documents ?? [], async (item) => uploadEmployeeDocument(userId, item))
    : { left: q.documents ?? [], errors: [] as string[] };
  notes.push(...docResult.errors);
  await saveQueue({ punches: punches.left, photos: [...held, ...photoResult.left], reports, documents: docResult.left });
  return notes;
}

export async function uploadEmployeeDocument(userId: string, item: DocUpload): Promise<boolean> {
  const fileName = employeeDocFileName(item.fileName);
  const path = employeeDocPath(userId, item.id, fileName);
  if (!item.rowSaved) {
    const { error } = await supabase.from('employee_documents').insert({
      id: item.id, owner_id: userId, category: item.category, name: item.name,
      issuer: item.issuer, document_number: item.documentNumber, issued_on: item.issuedOn, expires_on: item.expiresOn,
      file_name: fileName, storage_path: path, replaces_id: item.replacesId, status: 'Submitted',
    });
    if (error && !/duplicate key/i.test(error.message)) throw new Error(error.message);
  }
  let body: ArrayBuffer;
  try {
    body = await new File(item.uri).arrayBuffer();
  } catch {
    const res = await fetch(item.uri);
    body = await res.arrayBuffer();
  }
  const up = await supabase.storage.from('employee-docs').upload(path, body, { contentType: 'image/jpeg', upsert: false });
  if (up.error && !/already exists/i.test(up.error.message)) throw new DocRowSavedError(up.error.message);
  return true;
}

export type { PersonalDocCategory };

export type MyDocument = {
  id: string; category: string; name: string; status: string; expires_on: string | null;
  review_note: string | null; storage_path: string; file_name: string;
};

export async function loadMyDocuments(): Promise<MyDocument[]> {
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) throw new Error('Sign in required');
  const { data, error } = await supabase.from('employee_documents')
    .select('id, category, name, status, expires_on, review_note, storage_path, file_name')
    .eq('owner_id', user.user.id)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as MyDocument[];
}

export async function openMyDocument(path: string): Promise<void> {
  const signed = await supabase.storage.from('employee-docs').createSignedUrl(path, 60);
  if (signed.error || !signed.data?.signedUrl) throw new Error(signed.error?.message ?? 'Could not open the file.');
  await Linking.openURL(signed.data.signedUrl);
}

export async function loadPay(worker: WorkerClass): Promise<PayDoc[]> {
  const { data, error } = await supabase.from('payroll_documents')
    .select('id, doc_type, pay_date, pay_period_start, pay_period_end, tax_year, storage_path')
    .eq('status', 'Published').order('pay_date', { ascending: false });
  if (error) throw new Error(error.message);
  return visibleDocs((data ?? []) as PayDoc[], worker);
}

export async function latestConsent(type: string): Promise<boolean> {
  const { data, error } = await supabase.from('document_consents').select('granted, consent_type, created_at')
    .eq('consent_type', type).order('created_at', { ascending: false }).limit(1);
  if (error) throw new Error(error.message);
  return data?.[0]?.granted === true;
}

export async function grantConsent(type: string): Promise<void> {
  const text = CONSENT_TEXT[type];
  const { error } = await supabase.from('document_consents').insert({
    consent_type: type, granted: true, disclosure_version: text?.version ?? '2026-1', device: 'Rosenex Crew',
  });
  if (error) throw new Error(error.message);
}

export async function openPayDocument(doc: PayDoc, event: 'Viewed' | 'Downloaded' | 'Paper requested'): Promise<void> {
  const { error } = await supabase.rpc('log_document_event', { p_doc: doc.id, p_event: event, p_device: 'Rosenex Crew' });
  if (error) throw new Error(error.message);
  if (event === 'Paper requested') return;
  const signed = await supabase.storage.from('payroll-docs').createSignedUrl(doc.storage_path, 60);
  if (signed.error || !signed.data?.signedUrl) throw new Error(signed.error?.message ?? 'Could not open the file.');
  await Linking.openURL(signed.data.signedUrl);
}

export { consentFor, CONSENT_TEXT };

export type WeekSplit = { regular_hours: number; overtime_hours: number; double_hours: number; open_shifts: number };

export function mondayKey(back = 0, now = new Date()): string {
  const start = pacificWeekStart(now);
  const key = pacificDate(start);
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - back * 7)).toISOString().slice(0, 10);
}

export async function loadWeekHours(userId: string, week: string): Promise<WeekSplit | null> {
  const { data, error } = await supabase.rpc('week_hours_checked', { uid: userId, ws: week });
  if (error) throw new Error(error.message);
  const row = Array.isArray(data) ? data[0] : data;
  return (row ?? null) as WeekSplit | null;
}

export async function submitWeek(week: string, note: string): Promise<void> {
  const { error } = await supabase.rpc('submit_timesheet', { p_week: week, p_note: note || null });
  if (error) throw new Error(error.message);
}

export async function loadTimesheet(userId: string, week: string) {
  const { data, error } = await supabase.from('timesheets').select('id, status, regular_hours, overtime_hours, double_hours, employee_note, review_note, submitted_at')
    .eq('user_id', userId).eq('week_start', week).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function requestCorrection(input: {
  timeEntryId: string | null; kind: string; clockIn: string | null; clockOut: string | null; jobId: string | null; reason: string;
  breakMinutes?: number | null;
}): Promise<void> {
  const { error } = await supabase.from('time_corrections').insert({
    time_entry_id: input.timeEntryId, kind: input.kind, requested_clock_in: input.clockIn, requested_clock_out: input.clockOut,
    requested_job_id: input.jobId, requested_break_minutes: input.breakMinutes ?? null, reason: input.reason,
  });
  if (error) throw new Error(error.message);
}

export async function toggleRest(entryId: string): Promise<'started' | 'ended'> {
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) throw new Error('Please sign in again.');
  const open = await supabase.from('break_entries').select('id').eq('user_id', user.user.id).is('ended_at', null).maybeSingle();
  if (open.error) throw new Error(open.error.message);
  if (open.data) {
    const { error } = await supabase.from('break_entries').update({ ended_at: new Date().toISOString() }).eq('id', open.data.id);
    if (error) throw new Error(error.message);
    return 'ended';
  }
  const { error } = await supabase.from('break_entries').insert({ time_entry_id: entryId, user_id: user.user.id, kind: 'Rest' });
  if (error) throw new Error(error.message);
  return 'started';
}
