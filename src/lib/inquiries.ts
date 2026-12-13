import "server-only";
import { createClient as createAnon } from "@supabase/supabase-js";

export type InquiryInput = {
  first_name: string; last_name: string; email: string; phone?: string | null; organization?: string | null;
  project_type?: string | null; description: string; location?: string | null;
};

const MESSAGES: Record<string, string> = {
  missing_fields: "Please fill in your name, email and a project description.",
  bad_email: "Please enter a valid email address.",
  too_long: "That description is too long. Please shorten it or email us.",
  rate_limited: "We already received several requests from you in the last hour. We'll be in touch soon.",
};

/** Reads an inquiry from form fields (works for rosenex.co field names and ours). */
export function inquiryFromForm(get: (k: string) => string): InquiryInput {
  const pick = (...keys: string[]) => keys.map(get).find((v) => v.trim()) ?? "";
  let first = pick("first_name", "firstName", "first-name", "fname");
  let last = pick("last_name", "lastName", "last-name", "lname");
  const full = pick("name", "full_name", "your-name");
  if (!first && full) { const parts = full.trim().split(/\s+/); first = parts[0]; last = last || parts.slice(1).join(" ") || "-"; }
  return {
    first_name: first, last_name: last, email: pick("email", "your-email"),
    phone: pick("phone", "tel", "your-phone") || null,
    organization: pick("organization", "company", "agency", "org") || null,
    project_type: pick("project_type", "projectType", "project-type", "type") || null,
    description: pick("description", "message", "project_description", "details", "your-message"),
    location: pick("location", "project_location", "address") || null,
  };
}

/** Saves an inquiry through the rate-limited database function. Uses no user session. */
export async function submitInquiry(input: InquiryInput, source: "Website" | "rosenex.co" | "App", ip: string | null) {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return { ok: false as const, error: "The app isn't connected to its database." };
  const supabase = createAnon(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.rpc("submit_inquiry", {
    p_first_name: input.first_name, p_last_name: input.last_name, p_email: input.email, p_phone: input.phone ?? null,
    p_organization: input.organization ?? null, p_project_type: input.project_type ?? null, p_description: input.description,
    p_location: input.location ?? null, p_source: source, p_ip: ip,
  });
  if (error) {
    const key = Object.keys(MESSAGES).find((k) => error.message.includes(k));
    return { ok: false as const, error: key ? MESSAGES[key] : "We couldn't send your request. Please email info@rosenex.co." };
  }
  return { ok: true as const, id: data as string };
}

export function clientIp(h: Headers) {
  return (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || null;
}
