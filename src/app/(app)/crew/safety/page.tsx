import Link from "next/link";
import { STAFF, requireRole } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import SignaturePad from "@/components/SignaturePad";
import { signTailgate } from "./actions";
import { SAFETY_RECORDS_RESTRICTED } from "@/lib/crewAccess";

export default async function CrewSafety() {
  const { supabase, profile } = await requireRole(STAFF, { skipMfa: true });
  const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const safetyBlocked = profile.role === "executive" || (profile.role === "admin" && assurance.data?.currentLevel !== "aal2");
  const [{ data: talks }, { data: training }, { data: inspections }, { data: signed }] = await Promise.all([
    supabase.from("toolbox_talks").select("id,topic,talk_date,project_id").order("talk_date", { ascending: false }).limit(20),
    supabase.from("safety_training_records").select("id,course,completed_on,expires_on").eq("employee_id", profile.id).order("completed_on", { ascending: false }),
    supabase.from("safety_inspections").select("id,inspection_type,inspection_date,result").order("inspection_date", { ascending: false }).limit(10),
    supabase.from("toolbox_signatures").select("talk_id").eq("user_id", profile.id),
  ]);
  const signedIds = new Set((signed ?? []).map((r) => r.talk_id as string));
  return (
    <div>
      <Link href="/crew" className="text-sm font-semibold text-bronze-deep">← My work</Link>
      <div className="mt-3 rounded-md border border-line bg-white px-5 py-5">
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Crew</p>
        <h1 className="h-page mt-1">Safety</h1>
        <p className="mt-2 max-w-2xl text-mut">Tailgate meetings, your training records, and inspections for jobs you can open. This page does not send documents out.</p>
      </div>
      {safetyBlocked && <p className="mt-6 text-[15px] text-mut">{SAFETY_RECORDS_RESTRICTED}</p>}
      {!safetyBlocked && <>
      <section className="card mt-6">
        <h2 className="h-sec">Tailgate meetings</h2>
        <ul className="mt-3 divide-y divide-line">{(talks ?? []).map((t) => (
          <li key={t.id} className="py-3">
            <b>{t.topic}</b>
            <span className="block text-[13px] text-mut">{fmtDate(t.talk_date)}</span>
            {signedIds.has(t.id) ? (
              <p className="mt-2 text-[13px] font-semibold text-ok">Attendance signed</p>
            ) : (
              <form action={signTailgate} className="mt-3 max-w-md">
                <input type="hidden" name="talk_id" value={t.id} />
                <SignaturePad />
                <button className="btn mt-3">Sign attendance</button>
              </form>
            )}
          </li>
        ))}{!talks?.length && <li className="py-2 text-mut">No tailgate meetings on file for your jobs.</li>}</ul>
      </section>
      <section className="card mt-6">
        <h2 className="h-sec">My training</h2>
        <ul className="mt-3 divide-y divide-line">{(training ?? []).map((t) => (
          <li key={t.id} className="py-2"><b>{t.course}</b><span className="block text-[13px] text-mut">Completed {fmtDate(t.completed_on)}{t.expires_on ? ` · expires ${fmtDate(t.expires_on)}` : ""}</span></li>
        ))}{!training?.length && <li className="py-2 text-mut">No training records on file.</li>}</ul>
      </section>
      <section className="card mt-6">
        <h2 className="h-sec">Inspections</h2>
        <ul className="mt-3 divide-y divide-line">{(inspections ?? []).map((t) => (
          <li key={t.id} className="py-2"><b>{t.inspection_type}</b><span className="block text-[13px] text-mut">{fmtDate(t.inspection_date)} · {t.result}</span></li>
        ))}{!inspections?.length && <li className="py-2 text-mut">No inspections on file for your jobs.</li>}</ul>
      </section>
      </>}
    </div>
  );
}
