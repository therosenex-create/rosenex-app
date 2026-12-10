import { type NextRequest, NextResponse } from "next/server";
import { clientIp, inquiryFromForm, submitInquiry } from "@/lib/inquiries";

// Public endpoint for the Request a Quote form on rosenex.co.
// Accepts JSON (fetch from the site) or a normal HTML form post (redirects back with ?sent=1).
const ORIGINS = ["https://rosenex.co", "https://www.rosenex.co"];
const RETURN_HOSTS = ["rosenex.co", "www.rosenex.co", "app.rosenex.co"];

function cors(origin: string | null) {
  const h = new Headers({ Vary: "Origin" });
  if (origin && ORIGINS.includes(origin)) {
    h.set("Access-Control-Allow-Origin", origin);
    h.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    h.set("Access-Control-Allow-Headers", "Content-Type");
    h.set("Access-Control-Max-Age", "86400");
  }
  return h;
}

export function OPTIONS(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: cors(req.headers.get("origin")) });
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  const headers = cors(origin);
  const type = req.headers.get("content-type") ?? "";
  const isJson = type.includes("application/json");
  let fields: Record<string, string> = {};
  try {
    if (isJson) {
      const body = await req.json();
      if (body && typeof body === "object") for (const [k, v] of Object.entries(body)) fields[k] = typeof v === "string" ? v : v == null ? "" : String(v);
    } else {
      const form = await req.formData();
      form.forEach((v, k) => { if (typeof v === "string") fields[k] = v; });
    }
  } catch {
    fields = {};
  }
  const get = (k: string) => fields[k] ?? "";
  const honeypot = get("website") || get("_hp");
  const source = origin && ORIGINS.includes(origin) ? "rosenex.co" : "Website";
  const result = honeypot ? { ok: true as const, id: null } : await submitInquiry(inquiryFromForm(get), source, clientIp(req.headers));

  if (isJson) {
    return NextResponse.json(result.ok ? { ok: true } : { ok: false, error: result.error }, { status: result.ok ? 200 : 400, headers });
  }
  // Plain form post: send the visitor back to a thank-you page.
  let back = new URL("/request?sent=1", req.url);
  const ret = get("_return");
  try {
    const u = new URL(ret);
    if (u.protocol === "https:" && RETURN_HOSTS.includes(u.hostname)) { u.searchParams.set("sent", "1"); back = u; }
  } catch { /* default thank-you page */ }
  if (!result.ok) {
    back = new URL(`/request?error=${encodeURIComponent(result.error)}`, req.url);
  }
  return NextResponse.redirect(back, { status: 303, headers });
}
