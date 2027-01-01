import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";

/** Hands the website session to the crew web app so employees do not sign in twice. */
export async function GET() {
  const { supabase, user, profile } = await getSession();
  if (!supabase || !user || !profile) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const { data } = await supabase.auth.getSession();
  if (!data.session) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  return NextResponse.json({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  }, { headers: { "Cache-Control": "no-store" } });
}
