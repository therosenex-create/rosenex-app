import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Telephone & Communications data. The box (comms.py export-json) produces dashboard-data.json
 * (schema_version 1); it is loaded into public.comms_snapshot (see supabase/migrations/0009_telephone_comms.sql)
 * and read here. Nothing in this file invents or defaults any record: missing data renders as an empty state.
 */
export type Comm = {
  record_id: string; gmail_message_id: string; type: string; direction: string;
  from_number: string; caller_name: string; contact_match: string; received_at_pt: string;
  category: string; project: string; department: string; summary: string; transcript_or_text: string;
  deadlines: string; requested_actions: string; urgency: string; callback_needed: string; callback_id: string;
  status: string; source_link: string; drive_backup_link: string; processed_at: string; processing_notes: string;
};
export type Callback = {
  callback_id: string; record_id: string; who: string; number: string; reason: string; assigned_to: string;
  due: string; status: string; opened_at: string; closed_at: string; resolution: string;
};
export type Caller = { number: string; caller_name: string; count: number; first_at: string; last_at: string; record_ids: string[] };
export type Summary = {
  date: string; total_incoming_calls: number; missed_calls: number; new_voicemails: number; new_texts: number; other: number;
  urgent: number; pending_callbacks: number; overdue_callbacks: number; completed_callbacks: number;
  sync_errors: number; sync_error_details: string[];
};
export type CommsPayload = { schema_version: number; generated_at: string; timezone: string; summary_today: Summary | null; communications: Comm[]; callbacks: Callback[]; caller_history: Caller[] };

export type CommsLoad =
  | { state: "ok"; payload: CommsPayload; importedAt: string }
  | { state: "empty" } // table exists, nothing synced yet
  | { state: "setup" } // migration not applied yet
  | { state: "unsupported"; version: unknown }
  | { state: "error"; message: string };

export const SUPPORTED_SCHEMA = 1;

const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);
const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object") : []);

export function parsePayload(raw: unknown): CommsPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  const s = p.summary_today && typeof p.summary_today === "object" ? (p.summary_today as Record<string, unknown>) : null;
  const COMM_KEYS: (keyof Comm)[] = ["record_id", "gmail_message_id", "type", "direction", "from_number", "caller_name", "contact_match", "received_at_pt", "category", "project", "department", "summary", "transcript_or_text", "deadlines", "requested_actions", "urgency", "callback_needed", "callback_id", "status", "source_link", "drive_backup_link", "processed_at", "processing_notes"];
  const CB_KEYS: (keyof Callback)[] = ["callback_id", "record_id", "who", "number", "reason", "assigned_to", "due", "status", "opened_at", "closed_at", "resolution"];
  return {
    schema_version: num(p.schema_version),
    generated_at: str(p.generated_at),
    timezone: str(p.timezone) || "America/Los_Angeles",
    summary_today: s && {
      date: str(s.date), total_incoming_calls: num(s.total_incoming_calls), missed_calls: num(s.missed_calls), new_voicemails: num(s.new_voicemails),
      new_texts: num(s.new_texts), other: num(s.other), urgent: num(s.urgent), pending_callbacks: num(s.pending_callbacks),
      overdue_callbacks: num(s.overdue_callbacks), completed_callbacks: num(s.completed_callbacks), sync_errors: num(s.sync_errors),
      sync_error_details: Array.isArray(s.sync_error_details) ? s.sync_error_details.map(str) : [],
    },
    communications: arr(p.communications).map((r) => Object.fromEntries(COMM_KEYS.map((k) => [k, str(r[k])])) as Comm),
    callbacks: arr(p.callbacks).map((r) => Object.fromEntries(CB_KEYS.map((k) => [k, str(r[k])])) as Callback),
    caller_history: arr(p.caller_history).map((r) => ({
      number: str(r.number), caller_name: str(r.caller_name), count: num(r.count), first_at: str(r.first_at), last_at: str(r.last_at),
      record_ids: Array.isArray(r.record_ids) ? r.record_ids.map(str) : [],
    })),
  };
}

/** Reads the latest synced snapshot. RLS limits this table to admins; a non-admin simply gets no row. */
export async function loadComms(supabase: SupabaseClient): Promise<CommsLoad> {
  const { data, error } = await supabase.from("comms_snapshot").select("payload,imported_at").eq("id", true).maybeSingle();
  if (error) {
    if (error.code === "PGRST205" || error.code === "42P01") return { state: "setup" };
    return { state: "error", message: error.message };
  }
  if (!data) return { state: "empty" };
  const payload = parsePayload(data.payload);
  if (!payload) return { state: "error", message: "The stored snapshot is not valid JSON data." };
  if (payload.schema_version !== SUPPORTED_SCHEMA) return { state: "unsupported", version: payload.schema_version };
  return { state: "ok", payload, importedAt: str(data.imported_at) };
}

/** Only Gmail links are rendered as links; anything else is shown as plain text. */
export const safeGmailLink = (u: string) => (/^https:\/\/mail\.google\.com\//.test(u) ? u : "");
