import Link from "next/link";
import { notFound } from "next/navigation";
import { ROLE_LABEL, STAFF, requireRole } from "@/lib/auth";
import { fmtDate, fmtDateTime, money } from "@/lib/format";
import { approverRoles, type Approval } from "@/lib/approvals";
import StatusPill from "@/components/StatusPill";
import Flash from "@/components/Flash";
import { cancelApproval, decideApproval } from "../actions";

export default async function ApprovalDetail({ params, searchParams }: PageProps<"/approvals/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, profile } = await requireRole(STAFF);
  const { data } = await supabase.from("approvals").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const a = data as Approval;
  const ids = [a.requested_by, a.decided_by].filter(Boolean) as string[];
  const [{ data: people }, { data: project }] = await Promise.all([
    supabase.from("profiles").select("id,full_name,email").in("id", ids),
    a.project_id ? supabase.from("jobs").select("id,name").eq("id", a.project_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const name = (uid: string | null) => { const p = people?.find((x) => x.id === uid); return p?.full_name || p?.email || "—"; };
  const roles = approverRoles(a.kind, a.amount);
  const canDecide = a.status === "Pending" && a.requested_by !== profile.id && roles.includes(profile.role);
  const mine = a.requested_by === profile.id;

  return (
    <div className="max-w-3xl">
      <Link href="/approvals" className="text-sm font-semibold text-bronze-deep underline">← Approvals</Link>
      <div className="mt-2 flex flex-wrap items-center gap-3"><h1 className="h-page">{a.title}</h1><StatusPill status={a.status} /></div>
      <Flash sp={sp} />
      <dl className="card mt-5 grid gap-x-6 gap-y-3 sm:grid-cols-2">
        <div><dt className="text-[13px] text-mut">Type</dt><dd className="font-semibold">{a.kind}</dd></div>
        <div><dt className="text-[13px] text-mut">Requested by</dt><dd className="font-semibold">{name(a.requested_by)} · {fmtDateTime(a.created_at)}</dd></div>
        {a.amount != null && <div><dt className="text-[13px] text-mut">Amount</dt><dd className="font-semibold">{money(Number(a.amount))}</dd></div>}
        {a.start_date && <div><dt className="text-[13px] text-mut">Dates</dt><dd className="font-semibold">{fmtDate(a.start_date)}{a.end_date && a.end_date !== a.start_date ? ` to ${fmtDate(a.end_date)}` : ""}</dd></div>}
        {project && <div><dt className="text-[13px] text-mut">Project</dt><dd><Link href={`/projects/${project.id}`} className="font-semibold text-bronze-deep underline">{project.name}</Link></dd></div>}
        <div><dt className="text-[13px] text-mut">Who can approve</dt><dd className="font-semibold">{roles.map((r) => ROLE_LABEL[r]).join(", ")}</dd></div>
        {a.details && <div className="sm:col-span-2"><dt className="text-[13px] text-mut">Details</dt><dd className="whitespace-pre-wrap">{a.details}</dd></div>}
        {a.decided_at && a.status !== "Cancelled" && <div className="sm:col-span-2"><dt className="text-[13px] text-mut">Decision</dt><dd><b>{a.status}</b> by {name(a.decided_by)} · {fmtDateTime(a.decided_at)}{a.decision_note ? `: ${a.decision_note}` : ""}</dd></div>}
      </dl>

      {canDecide && (
        <form action={decideApproval} className="card mt-5 space-y-3">
          <input type="hidden" name="id" value={a.id} />
          <label className="label">Note (required to reject)<textarea name="note" rows={2} maxLength={1000} className="input" /></label>
          <div className="flex gap-2"><button name="decision" value="approve" className="btn-bronze">Approve</button><button name="decision" value="reject" className="btn">Reject</button></div>
        </form>
      )}
      {a.status === "Pending" && mine && (
        <form action={cancelApproval} className="mt-5"><input type="hidden" name="id" value={a.id} /><button className="btn">Cancel this request</button></form>
      )}
      {a.status === "Pending" && !canDecide && !mine && <p className="mt-5 text-mut">Waiting for: {roles.map((r) => ROLE_LABEL[r]).join(", ")}.</p>}
    </div>
  );
}
