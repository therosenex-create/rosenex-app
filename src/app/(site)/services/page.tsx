import type { Metadata } from "next";
import Link from "next/link";
import { SERVICES } from "@/lib/site";

export const metadata: Metadata = { title: "Services" };

export default function Services() {
  return (
    <div className="wrap py-12">
      <h1 className="h-page">Services</h1>
      <p className="mt-3 max-w-3xl text-lg text-mut">Civil construction, site development and public works, self-performed under our Class A General Engineering license.</p>
      <div className="mt-8 grid gap-5 md:grid-cols-2">
        {SERVICES.map((s) => (
          <section key={s.title} className="card">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-2xl font-bold text-navy">{s.title}</h2>
              {s.naics && <span className="pill text-steel">NAICS {s.naics}</span>}
            </div>
            <ul className="mt-3 grid gap-x-4 gap-y-1 text-[15px] sm:grid-cols-2">
              {s.items.map((i) => (<li key={i} className="flex gap-2"><span className="text-acc">■</span>{i}</li>))}
            </ul>
            {s.note && <p className="mt-3 text-[13px] text-mut">{s.note}</p>}
          </section>
        ))}
      </div>
      <div className="mt-10 flex flex-wrap items-center gap-4 rounded-xl bg-navy p-6 text-white">
        <p className="flex-1 text-lg">Bidding a project with this scope? Send us the plans and bid documents.</p>
        <Link href="/portal/new" className="btn-acc">Request a bid</Link>
      </div>
    </div>
  );
}
