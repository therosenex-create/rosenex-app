import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession, homeFor } from "@/lib/auth";
import LoginForm from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

export default async function Login({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : "";
  const { profile } = await getSession();
  if (profile) redirect(next || homeFor(profile.role));
  return (
    <div className="wrap py-12">
      <h1 className="h-page text-center">Rosenex portal</h1>
      <p className="mx-auto mb-6 mt-2 max-w-md text-center text-mut">Customers submit and track bid requests. Crew members clock in and see job info.</p>
      <LoginForm next={next} initial={sp.mode === "signup" ? "signup" : "signin"} />
    </div>
  );
}
