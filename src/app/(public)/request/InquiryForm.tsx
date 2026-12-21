"use client";
import { useActionState } from "react";
import { submitLead, type LeadState } from "./actions";
import { PROJECT_TYPES } from "@/lib/company";

export default function InquiryForm() {
  const [state, action, pending] = useActionState<LeadState, FormData>(submitLead, { ok: false });
  if (state.ok) {
    return (
      <div className="card border-ok/40">
        <h2 className="h-sec">Thanks, we got it.</h2>
        <p className="mt-2 text-mut">Rosenex responds within one business day. To share plans and track your bid, create a free portal account.</p>
        <a href="/login?mode=signup" className="btn-bronze mt-4">Create a customer account</a>
      </div>
    );
  }
  return (
    <form action={action} className="card grid gap-4 sm:grid-cols-2">
      <label className="label">First name *<input name="first_name" required className="input" autoComplete="given-name" /></label>
      <label className="label">Last name *<input name="last_name" required className="input" autoComplete="family-name" /></label>
      <label className="label">Email *<input name="email" type="email" required className="input" autoComplete="email" /></label>
      <label className="label">Phone<input name="phone" type="tel" className="input" autoComplete="tel" /></label>
      <label className="label sm:col-span-2">Organization / agency<input name="organization" className="input" autoComplete="organization" /></label>
      <label className="label sm:col-span-2">Project type *
        <select name="project_type" required className="input" defaultValue=""><option value="" disabled>Select…</option>{PROJECT_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
      </label>
      <label className="label sm:col-span-2">Project description *<textarea name="description" required rows={5} className="input" placeholder="Scope, location, bid date, PlanetBids or bid number" /></label>
      <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
      {state.error && <p className="text-sm font-semibold text-bronze sm:col-span-2">{state.error}</p>}
      <div className="sm:col-span-2"><button className="btn-bronze" disabled={pending}>{pending ? "Sending…" : "Submit request →"}</button></div>
      <p className="text-[13px] text-mut sm:col-span-2">Your details are used only to reply to your request.</p>
    </form>
  );
}
