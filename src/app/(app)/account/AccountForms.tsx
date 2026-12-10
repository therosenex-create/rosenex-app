"use client";
import { useActionState } from "react";
import { updateProfile, changePassword, type AccState } from "./actions";
import type { Profile } from "@/lib/auth";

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
        <p className="text-sm text-mut">Email: {profile.email} · Access: {profile.role}</p>
        {p.message && <p className="text-sm font-semibold text-ok">{p.message}</p>}{p.error && <p className="text-sm font-semibold text-acc">{p.error}</p>}
        <button className="btn-navy" disabled={pBusy}>Save profile</button>
      </form>
      <form action={wAction} className="card grid content-start gap-4">
        <h2 className="h-sec">Password</h2>
        <label className="label">New password<input name="password" type="password" minLength={8} required className="input" autoComplete="new-password" /></label>
        {w.message && <p className="text-sm font-semibold text-ok">{w.message}</p>}{w.error && <p className="text-sm font-semibold text-acc">{w.error}</p>}
        <button className="btn" disabled={wBusy}>Update password</button>
      </form>
    </div>
  );
}
