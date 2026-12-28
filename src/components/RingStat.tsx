export default function RingStat({
  label, value, hint, pct,
}: {
  label: string;
  value: string;
  hint: string;
  pct: number | null;
}) {
  const r = 28;
  const c = 2 * Math.PI * r;
  const filled = pct == null ? 0 : Math.max(0, Math.min(1, pct));
  return (
    <div className="flex items-center gap-4 rounded-[20px] border border-line bg-white px-4 py-4 shadow-[0_10px_28px_rgba(26,25,23,0.04)]">
      <svg width="72" height="72" viewBox="0 0 72 72" aria-hidden>
        <circle cx="36" cy="36" r={r} fill="none" stroke="#E4DDD0" strokeWidth="7" />
        <circle cx="36" cy="36" r={r} fill="none" stroke="#214235" strokeWidth="7" strokeDasharray={`${c * filled} ${c}`} strokeLinecap="round" transform="rotate(-90 36 36)" />
        <text x="36" y="40" textAnchor="middle" fontSize="12" fill="#1A1917">{pct == null ? "—" : `${Math.round(filled * 100)}%`}</text>
      </svg>
      <div className="min-w-0">
        <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-mut">{label}</div>
        <div className="mt-1 font-display text-[22px] font-medium leading-none tracking-tight tabular-nums">{value}</div>
        <div className="mt-1 text-[12px] text-mut">{hint}</div>
      </div>
    </div>
  );
}
