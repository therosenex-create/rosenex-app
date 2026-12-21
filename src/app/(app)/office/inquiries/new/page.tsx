import Link from "next/link";
import { OFFICE, requireRole, isAssignableStaff } from "@/lib/auth";
import { PROJECT_TYPES } from "@/lib/company";
import { MANUAL_SOURCES } from "@/lib/leads";
import { createInquiry } from "../../actions";

export default async function NewInquiry() {
  const { supabase, profile } = await requireRole(OFFICE);
  const { data: staffRows } = await supabase.from("profiles").select("id,full_name,email,active,access_state,employment_status").neq("role", "customer").order("full_name");
  const staff = (staffRows ?? []).filter(isAssignableStaff);
  return (
    <div className="max-w-3xl">
      <Link href="/office/inquiries" className="text-sm font-semibold text-bronze-deep">← Inquiries</Link>
      <h1 className="h-page mt-2">Log an inquiry</h1>
      <p className="mt-1 text-mut">For calls, emails, referrals and plan-room leads. Website requests arrive here on their own.</p>
      <form action={createInquiry} className="card mt-6 grid gap-4 sm:grid-cols-2">
        <label className="label">First name *<input name="first_name" required className="input" /></label>
        <label className="label">Last name<input name="last_name" className="input" /></label>
        <label className="label">Email *<input name="email" type="email" required className="input" /></label>
        <label className="label">Phone<input name="phone" type="tel" className="input" /></label>
        <label className="label">Organization / agency<input name="organization" className="input" /></label>
        <label className="label">Project location<input name="location" className="input" /></label>
        <label className="label">Project type<select name="project_type" className="input" defaultValue=""><option value="">Select…</option>{PROJECT_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label className="label">Source<select name="source" className="input" defaultValue="Phone">{MANUAL_SOURCES.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label className="label">Bid / decision date<input name="bid_due" type="date" className="input" /></label>
        <label className="label">Estimated value ($)<input name="estimated_value" inputMode="decimal" className="input" placeholder="85,000" /></label>
        <label className="label sm:col-span-2">Owner<select name="assigned_to" className="input" defaultValue={profile.id}>{staff?.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}</select></label>
        <label className="label sm:col-span-2">Scope / notes *<textarea name="description" required rows={5} className="input" placeholder="Scope, quantities, bid number, who referred them" /></label>
        <div className="sm:col-span-2"><button className="btn-bronze">Save inquiry</button></div>
      </form>
    </div>
  );
}
