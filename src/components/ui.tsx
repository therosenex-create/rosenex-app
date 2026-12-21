import Link from "next/link";

export function Kpi({ label, value, href, tone }: { label: string; value: string; href?: string; tone?: "bronze" | "ok" }) {
  const color = tone === "bronze" ? "text-bronze-deep" : tone === "ok" ? "text-ok" : "text-ink";
  return (
    <div className="bg-white px-4 py-5">
      <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-mut">{label}</div>
      <div className={`mt-2 font-display text-[28px] font-medium leading-none tabular-nums tracking-tight ${color}`}>
        {href ? <Link href={href} className="hover:underline">{value}</Link> : value}
      </div>
    </div>
  );
}

export function KpiRow({ children }: { children: React.ReactNode }) {
  return <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-3 lg:grid-cols-6">{children}</div>;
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
