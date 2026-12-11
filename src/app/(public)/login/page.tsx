import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession, homeFor } from "@/lib/auth";
import LoginForm from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

export default async function Login({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : "";
  const { profile } = await getSession();
  if (profile) redirect(profile.active ? next || homeFor(profile.role) : "/inactive");
  return (
    <div className="wrap py-12">
      <h1 className="h-page text-center">Sign in to Rosenex</h1>
      <p className="mx-auto mb-6 mt-2 max-w-md text-center text-mut">Staff, field crews and customers all sign in here.</p>
      {sp.error === "link" && <p className="mx-auto mb-4 max-w-md text-center font-semibold text-acc">That link has expired or was already used. Sign in, or request a new link.</p>}
      <LoginForm next={next} initial={sp.mode === "signup" ? "signup" : "signin"} />
    </div>
  );
}
