import Link from "next/link";
import { STAFF, requireRole } from "@/lib/auth";
import { serverNow } from "@/lib/time";
import CorrectionForm from "./CorrectionForm";

export default async function CrewCorrection() {
  const { supabase, profile } = await requireRole(STAFF, { skipMfa: true });
  const since = new Date(serverNow() - 45 * 864e5).toISOString();
  const [{ data: jobs }, { data: punches }] = await Promise.all([
    supabase.rpc("clock_jobs"),
    supabase.from("time_entries").select("id,clock_in,clock_out,job_id,job_name").eq("user_id", profile.id).is("voided_at", null).gte("clock_in", since).order("clock_in", { ascending: false }),
  ]);
  return (
    <div>
      <Link href="/crew" className="text-sm font-semibold text-bronze-deep">← Time clock</Link>
      <h1 className="h-page mt-2">Report a missed or wrong punch</h1>
      <p className="mt-1 text-mut">Punches are not edited. If your supervisor approves this, a replacement is added and the original is marked void.</p>
      <CorrectionForm
        jobs={(jobs ?? []) as { id: string; name: string }[]}
        punches={(punches ?? []) as { id: string; clock_in: string; clock_out: string | null; job_id: string | null; job_name: string | null }[]}
      />
    </div>
  );
}
