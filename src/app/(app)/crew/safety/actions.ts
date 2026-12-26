"use server";
import { revalidatePath } from "next/cache";
import { STAFF, requireRole } from "@/lib/auth";

function signatureOk(raw: string) {
  try {
    const parsed = JSON.parse(raw) as { strokes?: unknown };
    return Array.isArray(parsed.strokes) && parsed.strokes.some((stroke) => Array.isArray(stroke) && stroke.length >= 2);
  } catch {
    return false;
  }
}

export async function signTailgate(form: FormData) {
  const { supabase, profile } = await requireRole(STAFF, { skipMfa: true });
  const talkId = String(form.get("talk_id") ?? "");
  const signature = String(form.get("signature") ?? "");
  if (!talkId || !signatureOk(signature)) throw new Error("Sign the tailgate meeting before saving attendance.");
  const { error } = await supabase.from("toolbox_signatures").insert({
    talk_id: talkId,
    user_id: profile.id,
    signature: JSON.parse(signature),
  });
  if (error) throw new Error(error.code === "23505" ? "You already signed this meeting." : error.message);
  revalidatePath("/crew/safety");
}
