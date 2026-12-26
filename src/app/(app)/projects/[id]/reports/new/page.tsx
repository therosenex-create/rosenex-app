import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole, STAFF } from "@/lib/auth";
import ReportForm from "./ReportForm";

export default async function NewReport({ params }: PageProps<"/projects/[id]/reports/new">) {
  const { id } = await params;
  const { supabase, profile } = await requireRole(STAFF);
  const card = await supabase.rpc("crew_job_card", { pid: id });
  const fromCard = Array.isArray(card.data) ? card.data[0] : card.data;
  const p = (fromCard ?? (await supabase.from("jobs").select("id,name").eq("id", id).maybeSingle()).data) as { id: string; name: string } | null;
  if (!p) notFound();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
  return (
    <div className="max-w-3xl">
      <Link href={`/projects/${p.id}?tab=reports`} className="text-sm font-semibold text-bronze-deep">← {p.name}</Link>
      <h1 className="h-page mt-2">Daily report</h1>
      <p className="mb-6 mt-1 text-mut">The project manager and superintendent are notified when you submit.</p>
      <ReportForm projectId={p.id} userId={profile.id} today={today} />
    </div>
  );
}
