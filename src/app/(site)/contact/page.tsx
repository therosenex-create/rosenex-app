import type { Metadata } from "next";
import Link from "next/link";
import { COMPANY } from "@/lib/site";
import ContactForm from "./ContactForm";

export const metadata: Metadata = { title: "Contact & quotes" };

export default function Contact() {
  return (
    <div className="wrap grid gap-10 py-12 md:grid-cols-[1.3fr_1fr]">
      <div>
        <h1 className="h-page">Request a quote</h1>
        <p className="mt-3 text-lg text-mut">Tell us about the project. We respond within one business day.</p>
        <div className="mt-6"><ContactForm /></div>
      </div>
      <aside className="space-y-5">
        <div className="rounded-xl bg-navy p-6 text-white">
          <h2 className="text-2xl font-bold">Bidding a public project?</h2>
          <p className="mt-2 text-slate-200">Use the Rosenex bid portal to upload plans and specs, then follow your request from review to quote.</p>
          <Link href="/portal/new" className="btn-acc mt-4">Open the bid portal</Link>
        </div>
        <div className="card text-[15px]">
          <h2 className="h-sec">Contact</h2>
          <p className="mt-2">{COMPANY.address}</p>
          <p className="mt-2">Main: <a className="font-semibold underline" href="tel:+16193520303">{COMPANY.phoneMain}</a></p>
          <p>Mobile: <a className="font-semibold underline" href="tel:+18583663322">{COMPANY.phoneMobile}</a></p>
          <p>Email: <a className="font-semibold underline" href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a></p>
          <p className="mt-3 text-[13px] text-mut">CSLB #1135412 (Class A) · DIR #2000011009 · SB/SBPW #2050880</p>
        </div>
      </aside>
    </div>
  );
}
