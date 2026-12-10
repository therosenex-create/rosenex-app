"use server";
import { createClient } from "@/lib/supabase/server";

export type LeadState = { ok: boolean; error?: string };

export async function submitLead(_prev: LeadState, form: FormData): Promise<LeadState> {
  if (form.get("website")) return { ok: true }; // honeypot: bots fill hidden fields
  const get = (k: string) => String(form.get(k) ?? "").trim();
  const lead = {
    first_name: get("first_name"), last_name: get("last_name"), email: get("email"),
    phone: get("phone") || null, organization: get("organization") || null,
    project_type: get("project_type") || null, description: get("description"),
  };
  if (!lead.first_name || !lead.last_name || !lead.email || !lead.description) return { ok: false, error: "Please fill in the required fields." };
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return { ok: false, error: "The site isn't connected to its database yet." };
  const supabase = await createClient();
  const { error } = await supabase.from("leads").insert(lead);
  return error ? { ok: false, error: "Couldn't send. Please email us directly." } : { ok: true };
}
