"use server";
import { revalidatePath } from "next/cache";
import { EVERYONE, requireRole } from "@/lib/auth";

export async function setMyRequestStatus(form: FormData) {
  const { supabase, profile } = await requireRole(EVERYONE, { skipMfa: true });
  const id = String(form.get("id"));
  const status = String(form.get("status"));
  if (!["Accepted", "Withdrawn"].includes(status)) return;
  // Database trigger enforces which transitions a customer may make.
  await supabase.from("bid_requests").update({ status }).eq("id", id).eq("customer_id", profile.id);
  revalidatePath(`/portal/requests/${id}`);
  revalidatePath("/portal");
}
