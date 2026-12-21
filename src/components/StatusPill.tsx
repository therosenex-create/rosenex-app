const TONE: Record<string, "bronze" | "ok" | "ink" | "mut"> = {
  Received: "bronze", New: "bronze", Pursuing: "bronze",
  Reviewing: "ink", "Quote sent": "ink", "Bid submitted": "ink", Submitted: "ink", "In progress": "ink", Contacted: "ink",
  Accepted: "ok", Active: "ok", Done: "ok", "To do": "ink", Blocked: "bronze", "On hold": "bronze", "Pre-construction": "ink", Awarded: "ok", Complete: "ok", Won: "ok", Qualified: "ink", Quoting: "ink", Urgent: "bronze", High: "bronze",
  Draft: "mut", Approved: "ok", Rejected: "bronze", Locked: "ink", Pending: "bronze", Cancelled: "mut",
};

const CLASS = {
  bronze: "bg-[#F4EDE3] text-bronze-deep",
  ok: "bg-[#E7EFEA] text-ok",
  ink: "bg-panel text-ink",
  mut: "bg-panel text-mut",
};

export default function StatusPill({ status }: { status: string }) {
  const tone = TONE[status] ?? "mut";
  return <span className={`pill ${CLASS[tone]}`}>{status}</span>;
}
