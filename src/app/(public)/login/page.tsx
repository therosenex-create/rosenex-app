import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { getSession, homeFor } from "@/lib/auth";
import { COMPANY } from "@/lib/company";
import LoginForm from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

export default async function Login({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : "";
  const { profile } = await getSession();
  if (profile) redirect(profile.active ? next || homeFor(profile.role) : "/inactive");
  return (
    <div className="grid lg:grid-cols-2">
      <div className="relative hidden min-h-[calc(100vh-8.5rem)] lg:block">
        <Image src="/images/login.webp" alt="Refined concrete architectural geometry" fill priority unoptimized className="object-cover" sizes="50vw" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink/75 via-ink/15 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-10 text-white">
          <p className="text-[12px] font-medium uppercase tracking-[0.2em] text-white/75">Class A General Engineering</p>
          <p className="mt-2 font-display text-4xl font-medium tracking-[-0.03em]">Rosenex</p>
          <p className="mt-2 text-sm text-white/80">{COMPANY.license}</p>
        </div>
      </div>
      <div className="flex items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-md">
          {sp.error === "link" && <p className="mb-4 font-medium text-bronze-deep">That link has expired or was already used. Sign in, or request a new link.</p>}
          <LoginForm next={next} initial={sp.mode === "signup" ? "signup" : "signin"} />
        </div>
      </div>
    </div>
  );
}
