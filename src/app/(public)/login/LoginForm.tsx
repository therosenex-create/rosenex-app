"use client";
import { useActionState, useState } from "react";
import { signIn, signUp, resetPassword, type AuthState } from "./actions";

export default function LoginForm({ next, initial }: { next: string; initial: "signin" | "signup" }) {
  const [mode, setMode] = useState<"signin" | "signup" | "reset">(initial);
  const [inState, inAction, inPending] = useActionState<AuthState, FormData>(signIn, {});
  const [upState, upAction, upPending] = useActionState<AuthState, FormData>(signUp, {});
  const [rsState, rsAction, rsPending] = useActionState<AuthState, FormData>(resetPassword, {});
  const tab = (m: typeof mode, label: string) => (
    <button type="button" onClick={() => setMode(m)} className={`tab flex-1 ${mode === m ? "tab-on" : ""}`}>{label}</button>
  );
  const title = mode === "reset" ? "Reset password" : mode === "signup" ? "Create account" : "Sign in";
  return (
    <div className="w-full">
      <h1 className="h-page">{title}</h1>
      <p className="mt-2 text-mut">{mode === "reset" ? "We will email a link to choose a new password." : "Staff, field crews, and customers use the same entrance. Two-factor checks appear when a protected record requires them."}</p>
    <div className="card mt-6 w-full">
      {mode !== "reset" && <div className="flex border-b border-line">{tab("signin", "Sign in")}{tab("signup", "Create account")}</div>}
      {mode === "signin" && (
        <form action={inAction} className="mt-5 grid gap-4">
          <input type="hidden" name="next" value={next} />
          <label className="label">Email<input name="email" type="email" required className="input" autoComplete="email" /></label>
          <label className="label">Password<input name="password" type="password" required className="input" autoComplete="current-password" /></label>
          {inState.error && <p className="text-sm font-medium text-bronze-deep">{inState.error}</p>}
          <button className="btn-ink" disabled={inPending}>{inPending ? "Signing in…" : "Sign in"}</button>
          <button type="button" className="text-left text-sm text-bronze-deep underline underline-offset-4" onClick={() => setMode("reset")}>Forgot password?</button>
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
          {upState.error && <p className="text-sm font-medium text-bronze-deep">{upState.error}</p>}
          {upState.message && <p className="text-sm font-medium text-ok">{upState.message}</p>}
          <button className="btn-ink" disabled={upPending}>{upPending ? "Creating…" : "Create account"}</button>
          <p className="text-[13px] text-mut">Customers get the bid portal right away. Rosenex staff: use the email address your invitation was sent to, and your staff access is set up automatically.</p>
        </form>
      )}
      {mode === "reset" && (
        <form action={rsAction} className="mt-5 grid gap-4">
          <label className="label">Email<input name="email" type="email" required className="input" /></label>
          {rsState.message && <p className="text-sm font-medium text-ok">{rsState.message}</p>}
          <button className="btn-ink" disabled={rsPending}>Send reset link</button>
          <button type="button" className="text-left text-sm text-bronze-deep underline underline-offset-4" onClick={() => setMode("signin")}>Back to sign in</button>
        </form>
      )}
    </div>
    </div>
  );
}
