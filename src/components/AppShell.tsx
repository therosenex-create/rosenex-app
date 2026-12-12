import Link from "next/link";
import type { Profile } from "@/lib/auth";

const NAVS: Record<string, [string, string][]> = {
  customer: [["/portal", "My requests"], ["/portal/new", "New bid request"], ["/account", "Account"]],
  employee: [["/crew", "Time clock"], ["/account", "Account"]],
  admin: [["/admin", "Dashboard"], ["/admin/bids", "Bid Desk"], ["/admin/requests", "Requests & leads"], ["/admin/time", "Crew time"], ["/admin/jobs", "Jobs"], ["/admin/team", "Team & customers"], ["/admin/board", "Board"], ["/admin/communications", "Phone & messages"], ["/crew", "My time clock"], ["/account", "Account"]],
};

export default function AppShell({ profile, children }: { profile: Profile; children: React.ReactNode }) {
  const nav = NAVS[profile.role] ?? NAVS.customer;
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="bg-navy text-white">
        <div className="wrap flex flex-wrap items-center justify-between gap-3 py-3">
          <Link href="/" className="flex items-baseline gap-3">
            <span className="font-display text-[26px] font-bold tracking-[0.06em]">ROSENEX</span>
            <span className="text-sm text-slate-300">{profile.role === "admin" ? "Admin" : profile.role === "employee" ? "Crew" : "Bid portal"}</span>
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-slate-300 sm:inline">{profile.full_name || profile.email}</span>
            <form action="/auth/signout" method="post"><button className="rounded-md border border-white/30 px-3 py-1.5 hover:bg-white/10">Sign out</button></form>
          </div>
        </div>
        <nav className="wrap flex gap-1 overflow-x-auto pb-2 text-[15px]">
          {nav.map(([href, label]) => (
            <Link key={href} href={href} className="whitespace-nowrap rounded-md px-3 py-2 text-slate-200 hover:bg-white/10 hover:text-white">{label}</Link>
          ))}
        </nav>
      </header>
      <main className="wrap flex-1 py-8">{children}</main>
    </div>
  );
}
