const COLORS: Record<string, string> = {
  Received: "text-acc", New: "text-acc", Pursuing: "text-acc",
  Reviewing: "text-steel", "Quote sent": "text-steel", "Bid submitted": "text-steel", Submitted: "text-steel", "In progress": "text-steel", Contacted: "text-steel",
  Accepted: "text-ok", Awarded: "text-ok", Complete: "text-ok", Converted: "text-ok",
};
export default function StatusPill({ status }: { status: string }) {
  return <span className={`pill ${COLORS[status] ?? "text-mut"}`}>{status}</span>;
}
