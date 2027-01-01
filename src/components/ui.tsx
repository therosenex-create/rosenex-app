import Link from "next/link";

export function Kpi({ label, value, href, tone }: { label: string; value: string; href?: string; tone?: "bronze" | "ok" }) {
  const color = tone === "bronze" ? "text-bronze-deep" : tone === "ok" ? "text-ok" : "text-ink";
  return (
    <div className="rounded-[20px] border border-line bg-white px-4 py-5 shadow-[0_10px_28px_rgba(26,25,23,0.04)]">
      <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-mut">{label}</div>
      <div className={`mt-2 min-w-0 break-words font-display text-[clamp(1.15rem,2.2vw,1.75rem)] font-medium leading-tight tabular-nums tracking-tight ${color}`}>
        {href ? <Link href={href} className="hover:underline">{value}</Link> : value}
      </div>
    </div>
  );
}

export function KpiRow({ children }: { children: React.ReactNode }) {
  return <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{children}</div>;
}

export function Panel({ title, href, linkLabel, children }: { title: string; href?: string; linkLabel?: string; children: React.ReactNode }) {
  return (
    <section className="card">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="h-sec">{title}</h2>
        {href && <Link href={href} className="text-sm font-medium text-bronze-deep underline decoration-bronze/40 underline-offset-4">{linkLabel ?? "View all"}</Link>}
      </div>
      <ul className="mt-3 divide-y divide-line">{children}</ul>
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <li className="py-2 text-mut">{children}</li>;
}

export function PageHeader({ eyebrow, title, detail, actions }: { eyebrow?: string; title: React.ReactNode; detail?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow ? <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">{eyebrow}</p> : null}
        <h1 className="h-page mt-1">{title}</h1>
        {detail ? <div className="mt-2 max-w-2xl text-mut">{detail}</div> : null}
      </div>
      {actions}
    </div>
  );
}
