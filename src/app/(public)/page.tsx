import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, homeFor } from "@/lib/auth";
import { COMPANY } from "@/lib/company";

export const metadata: Metadata = { title: "Business app" };

const CAPABILITIES = [
  { src: "/images/sitework.webp", title: "Civil sitework", body: "Grading, utilities, and site preparation held to public-works standards." },
  { src: "/images/concrete.webp", title: "Concrete and structure", body: "Precision forming, reinforcement, and placement for durable civil work." },
  { src: "/images/geometry.webp", title: "Public works", body: "Streets, infrastructure, and agency projects delivered with clear records." },
];

export default async function Home() {
  const { profile } = await getSession();
  if (profile) redirect(profile.active ? homeFor(profile.role) : "/inactive");
  return (
    <div>
      <section className="relative min-h-[78vh] overflow-hidden bg-ink">
        <Image src="/images/hero.webp" alt="Minimalist architectural concrete and glass structure" fill priority unoptimized className="object-cover" sizes="100vw" />
        <div className="absolute inset-0 bg-gradient-to-r from-ink/90 via-ink/62 to-ink/15" />
        <div className="relative wrap flex min-h-[78vh] flex-col justify-end py-16 text-white sm:py-20">
          <p className="text-[12px] font-medium uppercase tracking-[0.22em] text-white/75">San Diego · Class A General Engineering</p>
          <h1 className="mt-4 font-display text-[clamp(48px,8vw,84px)] font-medium tracking-[-0.04em]">Rosenex</h1>
          <p className="mt-3 max-w-xl text-lg text-white/85">A quiet workspace for staff, field crews, and clients. {COMPANY.license}.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/login" className="btn min-h-12 bg-white px-6 text-ink hover:bg-paper-2">Sign in</Link>
            <Link href="/portal" className="inline-flex min-h-12 items-center rounded-md border border-white/70 bg-ink/35 px-6 font-medium text-white backdrop-blur-[2px] transition hover:bg-ink/50">Client portal</Link>
          </div>
        </div>
      </section>

      <section className="wrap py-16 sm:py-20">
        <div className="max-w-2xl">
          <p className="text-[12px] font-medium uppercase tracking-[0.18em] text-bronze-deep">Capabilities</p>
          <h2 className="h-sec mt-2">Built for the work, and for the record.</h2>
          <p className="mt-3 text-[16px] leading-7 text-mut">Customers follow bids and documents. Crews clock time and file daily reports. The office keeps schedule, finance, DIR, and safety in one place.</p>
        </div>
        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {CAPABILITIES.map((item) => (
            <article key={item.title} className="overflow-hidden rounded-md border border-line bg-white">
              <div className="relative aspect-[4/3]">
                <Image src={item.src} alt={item.title} fill unoptimized className="object-cover" sizes="(min-width: 768px) 33vw, 100vw" />
              </div>
              <div className="p-5">
                <h3 className="text-lg font-medium text-ink">{item.title}</h3>
                <p className="mt-2 text-[15px] leading-6 text-mut">{item.body}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="border-y border-line bg-white">
        <div className="wrap grid gap-10 py-16 md:grid-cols-3">
          <div>
            <p className="text-[12px] font-medium uppercase tracking-[0.18em] text-mut">Clients</p>
            <p className="mt-3 text-[15px] leading-7">Submit bid requests with plans, follow status, and review quotes in the customer portal.</p>
          </div>
          <div>
            <p className="text-[12px] font-medium uppercase tracking-[0.18em] text-mut">Field crews</p>
            <p className="mt-3 text-[15px] leading-7">Clock in by job, see the day’s schedule, and keep hours, photos, and documents close at hand.</p>
          </div>
          <div>
            <p className="text-[12px] font-medium uppercase tracking-[0.18em] text-mut">Office</p>
            <p className="mt-3 text-[15px] leading-7">Inquiries, estimating, projects, crew time, accounting, and compliance. Staff accounts are by invitation.</p>
          </div>
        </div>
      </section>

      <section className="wrap flex flex-wrap items-end justify-between gap-6 py-16">
        <div>
          <p className="text-[12px] font-medium uppercase tracking-[0.18em] text-bronze-deep">New project</p>
          <h2 className="h-sec mt-2">Request a quote</h2>
          <p className="mt-2 max-w-lg text-mut">Tell us about the work. Rosenex responds within one business day.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/request" className="btn-ink">Request a quote</Link>
          <a href={COMPANY.site} className="btn">Visit rosenex.co</a>
        </div>
      </section>
    </div>
  );
}
