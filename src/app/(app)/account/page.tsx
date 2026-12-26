import Link from "next/link";
import { EVERYONE, requireRole } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { daysLeft, expiryLabel, type CompanyDoc } from "@/lib/compliance";
import AccountForms from "./AccountForms";
import OfficeMfa from "./OfficeMfa";

export default async function Account({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase, profile } = await requireRole(EVERYONE, { skipMfa: true });
  const office = ["admin", "executive", "finance", "project_manager"].includes(profile.role);
  const assurance = office ? await supabase.auth.mfa.getAuthenticatorAssuranceLevel() : null;
  const aal2 = assurance?.data?.currentLevel === "aal2";
  const staff = profile.role !== "customer";
  const { data } = staff ? await supabase.from("company_documents").select("*").eq("holder_id", profile.id).order("expires_on") : { data: [] };
  const docs = (data ?? []) as CompanyDoc[];
  const signed = docs.some((d) => d.path) ? (await supabase.storage.from("company-docs").createSignedUrls(docs.filter((d) => d.path).map((d) => d.path!), 3600)).data ?? [] : [];
  return (
    <div>
      <h1 className="h-page mb-6">Account</h1>
      {office && !aal2 && <OfficeMfa required={sp.mfa === "required"} />}
      <AccountForms profile={profile} />
      {staff && (
        <section className="card mt-8">
          <h2 className="h-sec">My certifications</h2>
          <p className="mt-1 text-[15px] text-mut">Cards the office has on file, and the copies you upload yourself. You get a reminder before each one expires. <Link href="/documents" className="font-semibold text-bronze-deep underline">Upload a certification, ID, or form</Link>.</p>
          <ul className="mt-3 divide-y divide-line">{docs.map((d) => { const e = expiryLabel(daysLeft(d.expires_on)); const u = signed.find((x) => x.path === d.path)?.signedUrl; return (
            <li key={d.id} className="flex flex-wrap justify-between gap-3 py-2">
              <span><b>{d.name}</b>{u && <a href={u} target="_blank" rel="noreferrer" className="ml-2 text-[13px] text-bronze-deep underline">Open</a>}</span>
              <span className={e.tone}>{e.text}{d.expires_on ? ` · ${fmtDate(d.expires_on)}` : ""}</span>
            </li>); })}
            {!docs.length && <li className="py-2 text-mut">None on file. Send copies of your cards to the office.</li>}
          </ul>
        </section>
      )}
    </div>
  );
}
