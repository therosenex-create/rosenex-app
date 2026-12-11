"use client";
import { useActionState, useState } from "react";
import { signIn, signUp, resetPassword, type AuthState } from "./actions";

export default function LoginForm({ next, initial }: { next: string; initial: "signin" | "signup" }) {
  const [mode, setMode] = useState<"signin" | "signup" | "reset">(initial);
  const [inState, inAction, inPending] = useActionState<AuthState, FormData>(signIn, {});
  const [upState, upAction, upPending] = useActionState<AuthState, FormData>(signUp, {});
  const [rsState, rsAction, rsPending] = useActionState<AuthState, FormData>(resetPassword, {});
  const tab = (m: typeof mode, label: string) => (
    <button type="button" onClick={() => setMode(m)} className={`flex-1 border-b-2 py-3 font-semibold ${mode === m ? "border-acc text-navy" : "border-transparent text-mut"}`}>{label}</button>
  );
  return (
    <div className="card mx-auto w-full max-w-md">
      <div className="flex">{tab("signin", "Sign in")}{tab("signup", "Create account")}</div>
      {mode === "signin" && (
        <form action={inAction} className="mt-5 grid gap-4">
          <input type="hidden" name="next" value={next} />
          <label className="label">Email<input name="email" type="email" required className="input" autoComplete="email" /></label>
          <label className="label">Password<input name="password" type="password" required className="input" autoComplete="current-password" /></label>
          {inState.error && <p className="text-sm font-semibold text-acc">{inState.error}</p>}
          <button className="btn-navy" disabled={inPending}>{inPending ? "Signing in…" : "Sign in"}</button>
          <button type="button" className="text-left text-sm text-steel underline" onClick={() => setMode("reset")}>Forgot password?</button>
        </form>
      )}
      {mode === "signup" && (
        <form action={upAction} className="mt-5 grid gap-4">
          <input type="hidden" name="next" value={next} />
          <label className="label">Full name<input name="full_name" required className="input" autoComplete="name" /></label>
          <label className="label">Company / agency<input name="company" className="input" autoComplete="organization" /></label>
          <label className="label">Phone<input name="phone" type="tel" className="input" autoComplete="tel" /></label>
          <label className="label">Email<input name="email" type="email" required className="input" autoComplete="email" /></label>
          <label className="label">Password<input name="password" type="password" required minLength={8} className="input" autoComplete="new-password" /></label>
          {upState.error && <p className="text-sm font-semibold text-acc">{upState.error}</p>}
          {upState.message && <p className="text-sm font-semibold text-ok">{upState.message}</p>}
          <button className="btn-acc" disabled={upPending}>{upPending ? "Creating…" : "Create account"}</button>
          <p className="text-[13px] text-mut">Customers get the bid portal right away. Rosenex staff: use the email address your invitation was sent to, and your staff access is set up automatically.</p>
        </form>
      )}
      {mode === "reset" && (
        <form action={rsAction} className="mt-5 grid gap-4">
          <label className="label">Email<input name="email" type="email" required className="input" /></label>
          {rsState.message && <p className="text-sm font-semibold text-ok">{rsState.message}</p>}
          <button className="btn-navy" disabled={rsPending}>Send reset link</button>
        </form>
      )}
    </div>
  );
}
