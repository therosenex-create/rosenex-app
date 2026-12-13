import Link from "next/link";

export function Kpi({ label, value, href, tone }: { label: string; value: string; href?: string; tone?: "acc" | "ok" }) {
  const color = tone === "acc" ? "text-acc" : tone === "ok" ? "text-ok" : "";
  return (
    <div className="bg-white p-4">
      <div className="text-[13px] text-mut">{label}</div>
      <div className={`font-display text-3xl font-bold whitespace-nowrap ${color}`}>{href ? <Link href={href} className="hover:underline">{value}</Link> : value}</div>
    </div>
  );
}

export function KpiRow({ children }: { children: React.ReactNode }) {
  return <div className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line md:grid-cols-3 lg:grid-cols-6">{children}</div>;
}

export function Panel({ title, href, linkLabel, children }: { title: string; href?: string; linkLabel?: string; children: React.ReactNode }) {
  return (
    <section className="card">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="h-sec">{title}</h2>
        {href && <Link href={href} className="text-sm font-semibold text-steel underline">{linkLabel ?? "View all"}</Link>}
      </div>
      <ul className="mt-3 divide-y divide-line">{children}</ul>
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <li className="py-2 text-mut">{children}</li>;
}
