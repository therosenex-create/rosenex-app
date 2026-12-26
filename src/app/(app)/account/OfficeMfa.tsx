"use client";
import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/** Office, executive, administrator, and finance accounts must reach aal2. Enrollment is started by the signed-in person, never by the server. */
export default function OfficeMfa({ required }: { required?: boolean }) {
  const router = useRouter();
  const [secret, setSecret] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function start() {
    setBusy(true);
    setError("");
    const supabase = createClient();
    const listed = await supabase.auth.mfa.listFactors();
    if (listed.error) { setBusy(false); return setError(listed.error.message); }
    const verified = listed.data.totp.find((f) => f.status === "verified");
    if (verified) { setFactorId(verified.id); setBusy(false); return; }
    const enrolled = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Rosenex office" });
    setBusy(false);
    if (enrolled.error || !enrolled.data) return setError(enrolled.error?.message ?? "Could not start two-factor setup.");
    setFactorId(enrolled.data.id);
    setQr(enrolled.data.totp.qr_code);
    setSecret(enrolled.data.totp.secret);
  }

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    if (!factorId) return;
    setBusy(true);
    setError("");
    const supabase = createClient();
    const challenge = await supabase.auth.mfa.challenge({ factorId });
    if (challenge.error || !challenge.data) { setBusy(false); return setError(challenge.error?.message ?? "Could not start the check."); }
    const verified = await supabase.auth.mfa.verify({ factorId, challengeId: challenge.data.id, code: code.trim() });
    setBusy(false);
    if (verified.error) return setError(verified.error.message);
    router.refresh();
  }

  return (
    <section className="card mt-6 max-w-xl">
      <h2 className="h-sec">Two-factor sign-in</h2>
      <p className="mt-2 text-[15px] text-mut">
        {required
          ? "Office, executive, administrator, and financial accounts need a two-factor session before those areas open. Field check-in and your own documents stay available without this step."
          : "Two-factor protects office and financial information."}
      </p>
      {!factorId && <button className="btn-ink mt-4" disabled={busy} onClick={start}>{busy ? "Checking..." : "Continue"}</button>}
      {qr && <Image src={qr} alt="Authenticator setup code" width={160} height={160} unoptimized className="mt-4 bg-white" />}
      {secret && <p className="mt-2 break-all text-[13px] text-mut">Setup key: {secret}</p>}
      {factorId && (
        <form onSubmit={confirm} className="mt-4 flex flex-wrap items-end gap-3">
          <label className="label">Code from your authenticator<input name="code" inputMode="numeric" autoComplete="one-time-code" required className="input" value={code} onChange={(ev) => setCode(ev.target.value)} /></label>
          <button className="btn-ink" disabled={busy}>{busy ? "Checking..." : "Confirm"}</button>
        </form>
      )}
      {error && <p role="alert" className="mt-3 font-medium text-bronze-deep">{error}</p>}
    </section>
  );
}
