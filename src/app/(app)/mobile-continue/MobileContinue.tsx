"use client";
import { useEffect, useState } from "react";

/** Copies the website sign-in into the crew web app storage, then opens /mobile. */
export default function MobileContinue() {
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetch("/api/mobile-session", { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) { if (!cancelled) setError("Sign in again to open the crew app."); return; }
      const body = await res.json() as { access_token?: string; refresh_token?: string };
      if (!body.access_token || !body.refresh_token) { if (!cancelled) setError("Sign in again to open the crew app."); return; }
      const ref = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || window.location.origin).hostname.split(".")[0];
      const key = `sb-${ref}-auth-token`;
      localStorage.setItem(key, JSON.stringify({
        access_token: body.access_token,
        refresh_token: body.refresh_token,
        token_type: "bearer",
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      }));
      window.location.replace("/mobile");
    })().catch(() => { if (!cancelled) setError("Could not open the crew app."); });
    return () => { cancelled = true; };
  }, []);
  return <p className="p-6 text-mut">{error || "Opening today’s work…"}</p>;
}
