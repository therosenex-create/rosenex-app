"use server";
import { headers } from "next/headers";
import { clientIp, inquiryFromForm, submitInquiry } from "@/lib/inquiries";

export type LeadState = { ok: boolean; error?: string };

export async function submitLead(_prev: LeadState, form: FormData): Promise<LeadState> {
  if (form.get("website")) return { ok: true }; // honeypot: bots fill hidden fields
  const input = inquiryFromForm((k) => String(form.get(k) ?? ""));
  const res = await submitInquiry(input, "App", clientIp(await headers()));
  return res.ok ? { ok: true } : { ok: false, error: res.error };
}
