import { createClient as createSupabase } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

// Called daily by Vercel Cron (vercel.json). The database function is idempotent: each reminder is sent once.
export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return NextResponse.json({ ok: false, error: "not configured" }, { status: 500 });
  const supabase = createSupabase(url, key, { auth: { persistSession: false } });
  const { data, error } = await supabase.rpc("send_expiry_reminders");
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, sent: data ?? 0 });
}
