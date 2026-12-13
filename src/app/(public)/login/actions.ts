"use server";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { homeFor, type Role } from "@/lib/auth";

export type AuthState = { error?: string; message?: string };

const KNOWN_HOSTS = ["app.rosenex.co", "rosenex-app.vercel.app", "localhost:3000"];

// Build auth email links on the domain the visitor is using, when it is one of ours.
async function siteUrl() {
  const h = await headers();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").toLowerCase();
  if (KNOWN_HOSTS.includes(host)) return `${host.startsWith("localhost") ? "http" : "https"}://${host}`;
  return process.env.NEXT_PUBLIC_SITE_URL || "https://app.rosenex.co";
}

const safeNext = (n: FormDataEntryValue | null) => {
  const s = String(n ?? "");
  return s.startsWith("/") && !s.startsWith("//") ? s : "";
};

export async function signIn(_p: AuthState, form: FormData): Promise<AuthState> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: String(form.get("email") ?? ""), password: String(form.get("password") ?? ""),
  });
  if (error || !data.user) return { error: "Email or password is incorrect." };
  const first = await supabase.from("profiles").select("role,active,access_state").eq("id", data.user.id).maybeSingle<{ role: Role; active: boolean; access_state?: string }>();
  const second = first.error ? await supabase.from("profiles").select("role,active").eq("id", data.user.id).maybeSingle<{ role: Role; active: boolean; access_state?: string }>() : first;
  const p = second.data;
  if (p && (!p.active || p.access_state === "disabled")) redirect("/inactive");
  if (p?.access_state === "former") redirect("/documents");
  redirect(safeNext(form.get("next")) || homeFor(p?.role ?? "customer"));
}

export async function signUp(_p: AuthState, form: FormData): Promise<AuthState> {
  const supabase = await createClient();
  const password = String(form.get("password") ?? "");
  if (password.length < 8) return { error: "Use at least 8 characters for the password." };
  const site = await siteUrl();
  const { data, error } = await supabase.auth.signUp({
    email: String(form.get("email") ?? ""), password,
    options: {
      emailRedirectTo: `${site}/auth/confirm`,
      data: { full_name: String(form.get("full_name") ?? ""), company: String(form.get("company") ?? ""), phone: String(form.get("phone") ?? "") },
    },
  });
  if (error) return { error: error.message };
  if (data.session) redirect(safeNext(form.get("next")) || "/");
  return { message: "Check your email to confirm your account, then sign in." };
}

export async function resetPassword(_p: AuthState, form: FormData): Promise<AuthState> {
  const supabase = await createClient();
  const site = await siteUrl();
  await supabase.auth.resetPasswordForEmail(String(form.get("email") ?? ""), { redirectTo: `${site}/auth/confirm?next=/account` });
  return { message: "If that email has an account, a reset link is on its way." };
}
