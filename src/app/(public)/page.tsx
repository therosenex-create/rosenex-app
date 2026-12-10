import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, homeFor } from "@/lib/auth";
import { COMPANY } from "@/lib/company";
import LoginForm from "./login/LoginForm";

export const metadata: Metadata = { title: "Business app" };

export default async function Home() {
  const { profile } = await getSession();
  if (profile) redirect(profile.active ? homeFor(profile.role) : "/inactive");
  return (
    <div className="wrap grid items-start gap-10 py-12 lg:grid-cols-[1fr_440px]">
      <div className="max-w-xl">
        <h1 className="h-page">Rosenex business app</h1>
        <p className="mt-3 text-lg text-mut">The secure workspace for Rosenex staff, field crews and customers. Sign in to reach your dashboard.</p>
        <ul className="mt-6 space-y-3 text-[15px]">
          <li className="card p-4"><b className="text-navy">Customers and agencies.</b> Submit bid requests with plans, follow status, review and accept quotes.</li>
          <li className="card p-4"><b className="text-navy">Field crews.</b> Clock in by job, see the company board and your hours.</li>
          <li className="card p-4"><b className="text-navy">Office and management.</b> Inquiries, estimating, jobs, crew time and people. Staff accounts are by invitation.</li>
        </ul>
        <p className="mt-6 text-[15px]">New project? <Link href="/request" className="font-semibold text-steel underline">Request a quote</Link> or visit <a href={COMPANY.site} className="font-semibold text-steel underline">rosenex.co</a>.</p>
      </div>
      <LoginForm next="" initial="signin" />
    </div>
  );
}
