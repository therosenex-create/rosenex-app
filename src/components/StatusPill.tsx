const COLORS: Record<string, string> = {
  Received: "text-acc", New: "text-acc", Pursuing: "text-acc",
  Reviewing: "text-steel", "Quote sent": "text-steel", "Bid submitted": "text-steel", Submitted: "text-steel", "In progress": "text-steel", Contacted: "text-steel",
  Accepted: "text-ok", Active: "text-ok", Done: "text-ok", "To do": "text-steel", Blocked: "text-acc", "On hold": "text-acc", "Pre-construction": "text-steel", Awarded: "text-ok", Complete: "text-ok", Won: "text-ok", Qualified: "text-steel", Quoting: "text-steel", Urgent: "text-acc", High: "text-acc",
  Draft: "text-mut", Approved: "text-ok", Rejected: "text-acc", Locked: "text-navy", Pending: "text-acc", Cancelled: "text-mut",
};
export default function StatusPill({ status }: { status: string }) {
  return <span className={`pill ${COLORS[status] ?? "text-mut"}`}>{status}</span>;
}
