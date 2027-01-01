"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { EVERYONE, requireRole } from "@/lib/auth";

export async function markRead(form: FormData) {
  const { supabase, profile } = await requireRole(EVERYONE, { skipMfa: true });
  const id = String(form.get("id") ?? "");
  let q = supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", profile.id).is("read_at", null);
  if (id) q = q.eq("id", id);
  await q;
  revalidatePath("/", "layout");
}

/** Marks one notification read and opens what it points to. */
export async function openNotification(form: FormData) {
  const { supabase, profile } = await requireRole(EVERYONE, { skipMfa: true });
  const id = String(form.get("id") ?? "");
  const { data } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id).eq("user_id", profile.id).select("link").maybeSingle();
  revalidatePath("/", "layout");
  const link = data?.link ?? "/notifications";
  redirect(link.startsWith("/") && !link.startsWith("//") ? link : "/notifications");
}
