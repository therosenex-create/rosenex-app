import Link from "next/link";
import { STAFF, requireRole } from "@/lib/auth";
import CorrectionForm from "./CorrectionForm";

export default async function CrewCorrection() {
  const { supabase } = await requireRole(STAFF);
  const { data: jobs } = await supabase.rpc("clock_jobs");
  return (
    <div>
      <Link href="/crew" className="text-sm font-semibold text-bronze-deep">← Time clock</Link>
      <h1 className="h-page mt-2">Report a missed or wrong punch</h1>
      <p className="mt-1 text-mut">Punches are not edited. If your supervisor approves this, a replacement is added and the original is marked void.</p>
      <CorrectionForm jobs={(jobs ?? []) as { id: string; name: string }[]} />
    </div>
  );
}
