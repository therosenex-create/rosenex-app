import type { SupabaseClient } from "@supabase/supabase-js";

export async function listRequestFiles(supabase: SupabaseClient, customerId: string, requestId: string) {
  const folder = `${customerId}/${requestId}`;
  const { data } = await supabase.storage.from("plans").list(folder, { limit: 100 });
  const files = (data ?? []).filter((f) => f.name && f.id);
  if (!files.length) return [];
  const { data: signed } = await supabase.storage.from("plans").createSignedUrls(files.map((f) => `${folder}/${f.name}`), 3600);
  return files.map((f, i) => ({ name: f.name, size: (f.metadata?.size as number) ?? 0, url: signed?.[i]?.signedUrl ?? null }));
}
