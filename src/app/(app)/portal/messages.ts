"use server";
import { revalidatePath } from "next/cache";
import { EVERYONE, isOffice, requireRole } from "@/lib/auth";
import { back } from "@/lib/flash";

export async function postRequestMessage(form: FormData) {
  const { supabase, profile } = await requireRole(EVERYONE, { skipMfa: true });
  const id = String(form.get("request_id") ?? "");
  const body = String(form.get("body") ?? "").trim();
  const path = isOffice(profile.role) ? `/office/requests/${id}` : `/portal/requests/${id}`;
  if (!body) back(path, "error", "Write a message first.");
  const { error } = await supabase.from("request_messages").insert({ request_id: id, author_id: profile.id, body: body.slice(0, 4000) });
  if (error) back(path, "error", error.message);
  revalidatePath(path);
  back(path + "#messages", "ok", "Message sent.");
}
