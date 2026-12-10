import Link from "next/link";
import { getSession, homeFor } from "@/lib/auth";

const NAV = [
  ["/", "Home"], ["/about", "About"], ["/services", "Services"], ["/projects", "Projects"], ["/contact", "Contact"],
];

export default async function SiteHeader() {
  const { profile } = await getSession();
  const portalLabel = profile ? (profile.role === "admin" ? "Admin" : profile.role === "employee" ? "Crew" : "My portal") : "Sign in";
  return (
    <header className="bg-navy text-white">
      <div className="wrap flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4">
        <Link href="/" className="flex items-baseline gap-3">
          <span className="font-display text-[32px] font-bold tracking-[0.06em]">ROSENEX</span>
          <span className="hidden text-sm text-slate-300 sm:inline">Engineering &amp; Construction</span>
        </Link>
        <nav className="flex flex-wrap items-center gap-1 text-[15px]">
          {NAV.map(([href, label]) => (
            <Link key={href} href={href} className="rounded-md px-3 py-2 text-slate-200 hover:bg-white/10 hover:text-white">
              {label}
            </Link>
          ))}
          <Link href={profile ? homeFor(profile.role) : "/login"} className="ml-1 rounded-md border border-white/30 px-3 py-2 font-semibold hover:bg-white/10">
            {portalLabel}
          </Link>
          <Link href="/portal/new" className="btn-acc ml-1 min-h-10 px-4">Request a bid</Link>
        </nav>
      </div>
    </header>
  );
}
