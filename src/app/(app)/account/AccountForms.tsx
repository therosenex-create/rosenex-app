"use client";
import { useActionState } from "react";
import { updateProfile, changePassword, type AccState } from "./actions";
import type { Profile } from "@/lib/auth";

const LABELS: Record<string, string> = { admin: "Administrator", executive: "Executive", project_manager: "Project manager", finance: "Finance", employee: "Field employee", customer: "Customer" };

export default function AccountForms({ profile }: { profile: Profile }) {
  const [p, pAction, pBusy] = useActionState<AccState, FormData>(updateProfile, {});
  const [w, wAction, wBusy] = useActionState<AccState, FormData>(changePassword, {});
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <form action={pAction} className="card grid gap-4">
        <h2 className="h-sec">Profile</h2>
        <label className="label">Full name<input name="full_name" defaultValue={profile.full_name ?? ""} className="input" /></label>
        <label className="label">Company / agency<input name="company" defaultValue={profile.company ?? ""} className="input" /></label>
        <label className="label">Phone<input name="phone" defaultValue={profile.phone ?? ""} className="input" /></label>
        {profile.role !== "customer" && <>
          <label className="label">Emergency contact<input name="emergency_contact" defaultValue={profile.emergency_contact ?? ""} className="input" /></label>
          <label className="label">Emergency phone<input name="emergency_phone" defaultValue={profile.emergency_phone ?? ""} className="input" /></label>
        </>}
        <p className="text-sm text-mut">Email: {profile.email} · Access: {LABELS[profile.role] ?? profile.role}{profile.title ? ` · ${profile.title}` : ""}</p>
        {p.message && <p className="text-sm font-semibold text-ok">{p.message}</p>}{p.error && <p className="text-sm font-semibold text-bronze">{p.error}</p>}
        <button className="btn-ink" disabled={pBusy}>Save profile</button>
      </form>
      <form action={wAction} className="card grid content-start gap-4">
        <h2 className="h-sec">Password</h2>
        <label className="label">New password<input name="password" type="password" minLength={8} required className="input" autoComplete="new-password" /></label>
        {w.message && <p className="text-sm font-semibold text-ok">{w.message}</p>}{w.error && <p className="text-sm font-semibold text-bronze">{w.error}</p>}
        <button className="btn" disabled={wBusy}>Update password</button>
      </form>
    </div>
  );
}
