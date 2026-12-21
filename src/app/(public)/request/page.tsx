import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { COMPANY } from "@/lib/company";
import InquiryForm from "./InquiryForm";

export const metadata: Metadata = { title: "Request a quote" };

export default async function RequestQuote({ searchParams }: PageProps<"/request">) {
  const sp = await searchParams;
  return (
    <div className="wrap grid gap-10 py-12 md:grid-cols-[1.3fr_1fr]">
      <div>
        <p className="text-[12px] font-medium uppercase tracking-[0.18em] text-bronze-deep">New project</p>
        <h1 className="h-page mt-2">Request a quote</h1>
        {sp.sent ? (
          <div className="card mt-6 border-ok/30">
            <h2 className="h-sec">Thanks, we got it.</h2>
            <p className="mt-2 text-mut">Your request is in the Rosenex inbox. We respond within one business day.</p>
            <a href={COMPANY.site} className="btn mt-4">Back to rosenex.co</a>
          </div>
        ) : (
          <>
            <p className="mt-3 text-lg text-mut">Tell us about the project. We respond within one business day.</p>
            {typeof sp.error === "string" && <p className="mt-3 font-medium text-bronze-deep">{sp.error.slice(0, 200)}</p>}
            <div className="mt-6"><InquiryForm /></div>
          </>
        )}
      </div>
      <aside className="space-y-5">
        <div className="overflow-hidden rounded-md border border-line bg-white">
          <div className="relative aspect-[4/3]">
            <Image src="/images/sitework.webp" alt="Civil sitework and concrete deck" fill unoptimized className="object-cover" sizes="(min-width: 768px) 40vw, 100vw" />
          </div>
          <div className="p-6">
            <h2 className="h-sec">Have plans and specs to share?</h2>
            <p className="mt-2 text-mut">Create a customer account to upload plans, follow your request from review to quote, and accept the quote online.</p>
            <Link href="/portal/new" className="btn-ink mt-4">Open the customer portal</Link>
          </div>
        </div>
        <div className="card text-[15px]">
          <h2 className="h-sec">Contact</h2>
          <p className="mt-2">{COMPANY.address}</p>
          <p className="mt-2">Phone: <a className="font-medium underline underline-offset-4" href="tel:+16193520303">{COMPANY.phoneMain}</a></p>
          <p>Email: <a className="font-medium underline underline-offset-4" href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a></p>
        </div>
      </aside>
    </div>
  );
}
