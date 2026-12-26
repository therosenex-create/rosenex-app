import type { SupabaseClient } from "@supabase/supabase-js";

export type DirectoryPerson = {
  id: string; full_name: string | null; email: string | null; phone: string | null; role: string;
  title: string | null; trade: string | null; active: boolean; access_state?: string | null;
  employment_status?: string | null; company?: string | null;
};

/** Safe staff list. Coworkers never receive pay, hire, or QuickBooks fields. */
export async function loadDirectory(supabase: SupabaseClient) {
  const rpc = await supabase.rpc("staff_directory");
  if (!rpc.error) return (rpc.data ?? []) as DirectoryPerson[];
  const fallback = await supabase.from("profiles").select("id,full_name,email,phone,role,title,trade,active,access_state,employment_status,company").neq("role", "customer").order("full_name");
  return (fallback.data ?? []) as DirectoryPerson[];
}

export async function loadExcludedPunchIds(supabase: SupabaseClient) {
  const { data } = await supabase.from("time_entry_exclusions").select("entry_id").is("restored_at", null);
  return new Set((data ?? []).map((r) => r.entry_id as string));
}

export function markExcluded<T extends { id: string }>(rows: T[], excluded: Set<string>) {
  return rows.map((row) => ({ ...row, excluded_from_hours: excluded.has(row.id) }));
}
