"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo, useState } from "react";

export type NavLink = { href: string; label: string; match?: string[] };
export type NavSection = { id: string; label: string; href: string; icon: IconName; links: NavLink[] };
export type IconName = "overview" | "projects" | "field" | "finance" | "compliance" | "people" | "work" | "docs" | "time" | "tasks" | "requests" | "board" | "more" | "bell" | "user";

type ShellProfile = {
  role: string;
  full_name: string | null;
  email: string | null;
  roleLabel: string;
};

function pathMatches(pathname: string, href: string, extra: string[] = []) {
  if (href === "/portal") return pathname === "/portal" || pathname.startsWith("/portal/requests");
  const prefixes = [href, ...extra];
  return prefixes.some((prefix) => pathname === prefix || (prefix !== "/" && pathname.startsWith(prefix + "/")));
}

function sectionActive(pathname: string, section: NavSection) {
  if (section.links.length) {
    return section.links.some((link) => pathMatches(pathname, link.href, link.match));
  }
  return pathMatches(pathname, section.href);
}

function Icon({ name }: { name: IconName }) {
  const common = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  switch (name) {
    case "overview":
      return <svg {...common}><path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z" /></svg>;
    case "projects":
      return <svg {...common}><path d="M4 7h16M4 12h16M4 17h10" /><rect x="3" y="4" width="18" height="16" rx="1.5" /></svg>;
    case "field":
      return <svg {...common}><circle cx="12" cy="12" r="8" /><path d="M12 8v4l2.5 1.5" /></svg>;
    case "finance":
      return <svg {...common}><rect x="3.5" y="6" width="17" height="12" rx="1.5" /><path d="M3.5 10h17M8 14h3" /></svg>;
    case "compliance":
      return <svg {...common}><path d="M12 3 5 6v5c0 4.5 2.8 7.6 7 9 4.2-1.4 7-4.5 7-9V6z" /><path d="m9 12 2 2 4-4" /></svg>;
    case "people":
      return <svg {...common}><circle cx="9" cy="8" r="3" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0" /><circle cx="17" cy="9" r="2.2" /><path d="M16 19a4.2 4.2 0 0 1 4.5-4" /></svg>;
    case "work":
      return <svg {...common}><rect x="4" y="7" width="16" height="12" rx="1.5" /><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7" /></svg>;
    case "docs":
      return <svg {...common}><path d="M7 3.5h7l5 5V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1z" /><path d="M14 3.5V9h5" /></svg>;
    case "time":
      return <svg {...common}><rect x="4" y="5" width="16" height="15" rx="1.5" /><path d="M8 3.5V7M16 3.5V7M4 10h16" /></svg>;
    case "tasks":
      return <svg {...common}><path d="M9 7h11M9 12h11M9 17h11" /><path d="m4 7 1.2 1.2L7.5 6M4 12l1.2 1.2L7.5 11M4 17l1.2 1.2L7.5 16" /></svg>;
    case "requests":
      return <svg {...common}><path d="M5 6h14v10H8l-3 3z" /></svg>;
    case "board":
      return <svg {...common}><rect x="4" y="4" width="16" height="16" rx="1.5" /><path d="M8 9h8M8 13h5" /></svg>;
    case "more":
      return <svg {...common}><path d="M4 7h16M4 12h16M4 17h16" /></svg>;
    case "bell":
      return <svg {...common}><path d="M6 16h12l-1.2-2.2a6 6 0 0 1-.8-3V9a4 4 0 1 0-8 0v1.8c0 1.1-.3 2.1-.8 3z" /><path d="M10 16a2 2 0 0 0 4 0" /></svg>;
    case "user":
      return <svg {...common}><circle cx="12" cy="8" r="3.2" /><path d="M5 19a7 7 0 0 1 14 0" /></svg>;
    default:
      return <svg {...common}><path d="M5 12h14M12 5v14" /></svg>;
  }
}

export default function ShellFrame({
  profile, unread, sections, children,
}: {
  profile: ShellProfile;
  unread: number;
  sections: NavSection[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const active = useMemo(() => sections.find((section) => sectionActive(pathname, section)) ?? sections[0], [pathname, sections]);
  const primary = sections.slice(0, 4);
  const home = profile.role === "customer" ? "/portal" : profile.role === "employee" ? "/crew" : "/dashboard";

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur">
        <div className="wrap flex items-center justify-between gap-3 py-3">
          <Link href={home} className="flex min-h-11 items-baseline gap-3">
            <span className="font-display text-[22px] font-medium tracking-[0.18em]">ROSENEX</span>
            <span className="hidden text-sm text-mut sm:inline">{profile.roleLabel}</span>
          </Link>
          <div className="flex items-center gap-1">
            <Link href="/notifications" className="relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-ink hover:bg-panel" aria-label={`Notifications, ${unread} unread`}>
              <Icon name="bell" />
              {unread > 0 && <span className="absolute right-1.5 top-1.5 min-w-4 rounded-full bg-bronze-deep px-1 text-center text-[10px] font-medium leading-4 text-white tabular-nums">{unread > 99 ? "99+" : unread}</span>}
            </Link>
            <Link href="/account" className="hidden min-h-11 items-center gap-2 rounded-md px-3 text-sm text-ink hover:bg-panel sm:inline-flex">
              <Icon name="user" />
              <span className="max-w-[160px] truncate">{profile.full_name || profile.email}</span>
            </Link>
            <form action="/auth/signout" method="post" className="hidden sm:block">
              <button className="btn min-h-11 px-3 text-sm">Sign out</button>
            </form>
            <button type="button" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md hover:bg-panel lg:hidden" aria-expanded={menuOpen} aria-label="Open menu" onClick={() => setMenuOpen((open) => !open)}>
              <Icon name="more" />
            </button>
          </div>
        </div>

        <nav className="wrap hidden gap-1 pb-2 lg:flex" aria-label="Primary">
          {sections.map((section) => {
            const on = active?.id === section.id;
            return (
              <Link key={section.id} href={section.href} className={`inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-[14px] font-medium transition ${on ? "bg-ink-2 text-white" : "text-ink hover:bg-panel"}`}>
                <Icon name={section.icon} />
                {section.label}
              </Link>
            );
          })}
        </nav>

        {active?.links.length ? (
          <nav className="border-t border-line bg-paper-2" aria-label={active.label}>
            <div className="wrap flex gap-1 overflow-x-auto py-1">
              {active.links.map((link) => {
                const on = pathMatches(pathname, link.href, link.match);
                return (
                  <Link key={link.href} href={link.href} aria-current={on ? "page" : undefined} className={`tab ${on ? "tab-on" : ""}`}>
                    {link.label}
                  </Link>
                );
              })}
            </div>
          </nav>
        ) : null}
      </header>

      {menuOpen && (
        <div className="fixed inset-0 z-40 bg-ink/30 lg:hidden" onClick={() => setMenuOpen(false)}>
          <div className="absolute inset-y-0 right-0 flex w-[min(100%,22rem)] flex-col bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <span className="font-medium">Menu</span>
              <button type="button" className="btn min-h-11 px-3" onClick={() => setMenuOpen(false)}>Close</button>
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-4">
              {sections.map((section) => (
                <div key={section.id} className="mb-5">
                  <Link href={section.href} onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center gap-2 px-2 font-medium text-ink">
                    <Icon name={section.icon} />
                    {section.label}
                  </Link>
                  {section.links.map((link) => (
                    <Link key={link.href} href={link.href} onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center px-9 text-[15px] text-mut hover:text-ink">
                      {link.label}
                    </Link>
                  ))}
                </div>
              ))}
              <Link href="/account" onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center px-2 text-ink">Account</Link>
              <form action="/auth/signout" method="post" className="mt-2 px-2">
                <button className="btn w-full">Sign out</button>
              </form>
            </div>
          </div>
        </div>
      )}

      <main className="wrap flex-1 py-8 pb-28 lg:pb-10">{children}</main>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Mobile">
        <div className="flex">
          {primary.map((section) => {
            const on = active?.id === section.id;
            return (
              <Link key={section.id} href={section.href} className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${on ? "text-bronze-deep" : "text-mut"}`}>
                <Icon name={section.icon} />
                {section.label}
              </Link>
            );
          })}
          <button type="button" className="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-mut" onClick={() => setMenuOpen(true)}>
            <Icon name="more" />
            Menu
          </button>
        </div>
      </nav>
    </div>
  );
}
