import Link from "next/link";
import { ROLE_LABEL, type Profile, type Role } from "@/lib/auth";

type Item = [href: string, label: string];
const MINE: Item = ["/documents", "My documents"];
const OFFICE_CORE: Item[] = [["/dashboard", "Dashboard"], ["/office/inquiries", "Inquiries"], ["/office/requests", "Portal requests"], ["/office/bids", "Bid Desk"], ["/office/projects", "Projects"], ["/tasks", "Tasks"], ["/office/time", "Crew time"], ["/office/schedule", "Crew schedule"], ["/office/timesheets", "Timesheets"], ["/approvals", "Approvals"], ["/office/finance", "Finance"]];
const BOOKS: Item[] = [["/office/accounting", "Accounting"], ["/office/payments", "Payments"], ["/office/dir", "DIR"]];
const NAVS: Record<Role, Item[]> = {
  admin: [...OFFICE_CORE, ...BOOKS, ["/office/payroll", "Payroll files"], ["/office/safety", "Safety"], ["/office/people", "People"], ["/board", "Board"], ["/office/compliance", "Compliance"], ["/office/audit", "Audit log"], ["/office/communications", "Phone & messages"], ["/crew", "My time clock"], ["/timesheets", "My timesheets"], MINE],
  executive: [...OFFICE_CORE, ...BOOKS, ["/office/payroll", "Payroll files"], ["/office/safety", "Safety"], ["/office/people", "People"], ["/board", "Board"], ["/office/compliance", "Compliance"], ["/office/audit", "Audit log"], ["/office/communications", "Phone & messages"], ["/crew", "My time clock"], ["/timesheets", "My timesheets"], MINE],
  project_manager: [...OFFICE_CORE, ["/office/safety", "Safety"], ["/office/people", "Directory"], ["/board", "Board"], ["/crew", "My time clock"], ["/timesheets", "My timesheets"], MINE],
  finance: [["/dashboard", "Dashboard"], ["/office/finance", "Finance"], ...BOOKS, ["/office/payroll", "Payroll files"], ["/office/safety", "Safety"], ["/office/timesheets", "Timesheets"], ["/office/time", "Crew time"], ["/office/schedule", "Crew schedule"], ["/approvals", "Approvals"], ["/office/projects", "Projects"], ["/tasks", "Tasks"], ["/office/bids", "Bid Desk"], ["/office/requests", "Portal requests"], ["/office/compliance", "Compliance"], ["/office/people", "Directory"], ["/board", "Board"], ["/crew", "My time clock"], ["/timesheets", "My timesheets"], MINE],
  employee: [["/crew", "My work"], ["/documents", "My documents"], ["/timesheets", "My timesheets"], ["/tasks", "Tasks"], ["/approvals", "Requests"], ["/board", "Board"], ["/office/people", "Directory"]],
  customer: [["/portal", "My requests"], ["/portal/new", "New bid request"]],
};

export default function AppShell({ profile, unread, children }: { profile: Profile; unread: number; children: React.ReactNode }) {
  const nav = profile.access_state === "former"
    ? [["/documents", "My documents"] as Item]
    : (NAVS[profile.role] ?? NAVS.customer);
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="bg-navy text-white">
        <div className="wrap flex flex-wrap items-center justify-between gap-3 py-3">
          <Link href="/" className="flex items-baseline gap-3">
            <span className="font-display text-[26px] font-bold tracking-[0.06em]">ROSENEX</span>
            <span className="text-sm text-slate-300">{profile.role === "customer" ? "Customer portal" : ROLE_LABEL[profile.role]}</span>
          </Link>
          <div className="flex items-center gap-2 text-sm">
            <Link href="/notifications" className="relative rounded-md border border-white/30 px-3 py-1.5 hover:bg-white/10" aria-label={`Notifications, ${unread} unread`}>
              Notifications{unread > 0 && <span className="ml-2 rounded-full bg-acc px-2 py-0.5 text-xs font-bold">{unread > 99 ? "99+" : unread}</span>}
            </Link>
            <Link href="/account" className="hidden rounded-md px-3 py-1.5 text-slate-200 hover:bg-white/10 sm:inline">{profile.full_name || profile.email}</Link>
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
