import Link from "next/link";
import HeroScene from "@/components/HeroScene";
import { CAPABILITIES, COMPANY, PROJECTS } from "@/lib/site";

export default function Home() {
  const featured = PROJECTS.slice(0, 6);
  return (
    <>
      <section className="bg-navy text-white">
        <div className="wrap grid items-center gap-8 pb-12 pt-6 md:grid-cols-[1fr_1.1fr]">
          <div>
            <p className="text-sm font-semibold text-slate-300">Class A General Engineering Contractor · San Diego, CA</p>
            <h1 className="mt-3 text-[clamp(38px,5vw,56px)] font-bold">Built with engineering discipline. Delivered with field execution.</h1>
            <p className="mt-4 max-w-xl text-lg text-slate-200">
              Civil construction, site development and infrastructure for public agencies, school districts, commercial and residential owners across California.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/portal/new" className="btn-acc">Request a bid</Link>
              <Link href="/projects" className="btn border-white/30 bg-transparent text-white hover:bg-white/10">View projects</Link>
            </div>
            <p className="mt-4 text-sm text-slate-300">We respond to bid inquiries within one business day.</p>
          </div>
          <div className="aspect-[640/420] overflow-hidden rounded-2xl shadow-2xl ring-1 ring-white/10"><HeroScene /></div>
        </div>
      </section>

      <section className="wrap py-14">
        <h2 className="h-page">Core capabilities</h2>
        <div className="mt-6 grid gap-5 md:grid-cols-3">
          {CAPABILITIES.map((c) => (
            <div key={c.title} className="card">
              <h3 className="text-2xl font-bold text-navy">{c.title}</h3>
              <p className="mt-2 text-mut">{c.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-paper">
        <div className="wrap grid gap-8 py-14 md:grid-cols-2">
          <div>
            <h2 className="h-page">Licensed, bonded, public works ready</h2>
            <ul className="mt-5 space-y-3">
              {COMPANY.licenses.map((l) => (
                <li key={l.value} className="flex justify-between gap-4 border-b border-line pb-2"><span>{l.label}</span><b className="whitespace-nowrap">{l.value}</b></li>
              ))}
              <li className="flex justify-between gap-4 border-b border-line pb-2"><span>Public works</span><b>Prevailing wage compliant</b></li>
            </ul>
          </div>
          <div className="card">
            <h3 className="text-2xl font-bold text-navy">Bonding &amp; insurance</h3>
            <p className="mt-2 text-mut">General liability, auto liability, workers&apos; compensation and umbrella coverage. Bid, performance and payment bonds available. Certificates and bond forms on request.</p>
            <Link href="/contact" className="btn mt-4">Request documentation</Link>
          </div>
        </div>
      </section>

      <section className="wrap py-14">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="h-page">Recent project experience</h2>
          <Link href="/projects" className="font-semibold text-steel underline">Full project history</Link>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {featured.map((p) => (
            <div key={p.name} className="card">
              <div className="text-[13px] font-semibold text-acc">{p.client} · {p.category}</div>
              <h3 className="mt-1 text-xl font-bold text-navy">{p.name}</h3>
              <p className="mt-1 text-[15px] text-mut">{p.scope}</p>
              <p className="mt-2 text-[13px] text-mut">{p.status}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-steel text-white">
        <div className="wrap flex flex-wrap items-center justify-between gap-4 py-10">
          <div>
            <h2 className="text-3xl font-bold">Have plans or bid documents?</h2>
            <p className="mt-1 text-slate-200">Upload them in the bid portal and track your request from review to quote.</p>
          </div>
          <Link href="/portal/new" className="btn-acc">Start a bid request</Link>
        </div>
      </section>
    </>
  );
}
