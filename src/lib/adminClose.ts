/** Display-only. Older punches are not rewritten just to add this label. */
export const ADMIN_CLOSED_LABEL =
  "Closed by an administrator. The original source label stays on the punch.";

type AuditClose = {
  row_id: string | null;
  actor_id: string | null;
  action: string;
  changes: Record<string, unknown> | null;
};

function clockOutSetByOther(change: unknown): boolean {
  if (!change || typeof change !== "object") return false;
  const row = change as { from?: unknown; to?: unknown };
  return (row.from == null || row.from === "") && row.to != null && row.to !== "";
}

export function administratorClosed(
  punch: { id: string; user_id: string; clock_out: string | null; admin_closed_at?: string | null },
  audit: AuditClose[],
): boolean {
  if (!punch.clock_out) return false;
  if (punch.admin_closed_at) return true;
  return audit.some((row) =>
    row.action === "update"
    && row.row_id === punch.id
    && Boolean(row.actor_id)
    && row.actor_id !== punch.user_id
    && clockOutSetByOther(row.changes?.clock_out),
  );
}
