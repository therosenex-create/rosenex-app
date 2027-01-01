"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

export type NavLink = { href: string; label: string; match?: string[] };
export type NavSection = { id: string; label: string; href: string; icon: IconName; links: NavLink[] };
export type IconName =
  | "overview" | "projects" | "field" | "finance" | "compliance" | "people" | "work" | "docs" | "time"
  | "tasks" | "requests" | "board" | "more" | "bell" | "user" | "bids" | "reports" | "settings"
  | "search" | "collapse" | "plus" | "schedule";

export type SearchHit = { id: string; label: string; hint: string; href: string; group: string };
export type NoteItem = { id: string; title: string; body: string | null; link: string | null; created_at: string; read_at: string | null };
export type PendingItem = { label: string; href: string; count: number };

type ShellProfile = {
  role: string;
  full_name: string | null;
  email: string | null;
  roleLabel: string;
  mfa: "aal2" | "aal1" | "none";
};

function shortNavLabel(label: string) {
  return ({ "Executive Overview": "Overview", "Bids & Estimating": "Bids", "Field Operations": "Field", "People & HR": "People" } as Record<string, string>)[label] ?? label;
}

function splitHref(href: string) {
  const [path, query = ""] = href.split("?");
  return { path, query };
}

function pathMatches(pathname: string, search: string, href: string, extra: string[] = []) {
  if (href === "/portal") return pathname === "/portal" || pathname.startsWith("/portal/requests");
  const { path, query } = splitHref(href);
  const prefixes = [path, ...extra];
  const pathOk = prefixes.some((prefix) => pathname === prefix || (prefix !== "/" && pathname.startsWith(prefix + "/")));
  if (!pathOk) return false;
  if (!query) return true;
  const want = new URLSearchParams(query);
  const have = new URLSearchParams(search);
  for (const [k, v] of want.entries()) {
    if (have.get(k) !== v) return false;
  }
  return true;
}

function sectionActive(pathname: string, search: string, section: NavSection) {
  if (section.links.length) {
    return section.links.some((link) => pathMatches(pathname, search, link.href, link.match)) || pathMatches(pathname, search, section.href);
  }
  return pathMatches(pathname, search, section.href);
}

function Icon({ name }: { name: IconName }) {
  const common = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  switch (name) {
    case "overview":
      return <svg {...common}><path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z" /></svg>;
    case "projects":
      return <svg {...common}><rect x="3" y="4" width="18" height="16" rx="1.5" /><path d="M3 9h18M8 4v5" /></svg>;
    case "bids":
      return <svg {...common}><path d="M4 19V7l8-3 8 3v12" /><path d="M9 19v-6h6v6" /></svg>;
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
    case "reports":
      return <svg {...common}><path d="M5 19V9M10 19V5M15 19v-7M20 19V8" /></svg>;
    case "settings":
      return <svg {...common}><circle cx="12" cy="12" r="3" /><path d="M12 3.5v2.2M12 18.3v2.2M4.8 7.2l1.9 1.1M17.3 15.7l1.9 1.1M4.8 16.8l1.9-1.1M17.3 8.3l1.9-1.1" /></svg>;
    case "more":
      return <svg {...common}><path d="M4 7h16M4 12h16M4 17h16" /></svg>;
    case "bell":
      return <svg {...common}><path d="M6 16h12l-1.2-2.2a6 6 0 0 1-.8-3V9a4 4 0 1 0-8 0v1.8c0 1.1-.3 2.1-.8 3z" /><path d="M10 16a2 2 0 0 0 4 0" /></svg>;
    case "user":
      return <svg {...common}><circle cx="12" cy="8" r="3.2" /><path d="M5 19a7 7 0 0 1 14 0" /></svg>;
    case "search":
      return <svg {...common}><circle cx="11" cy="11" r="6" /><path d="m20 20-3.5-3.5" /></svg>;
    case "collapse":
      return <svg {...common}><path d="M15 6 9 12l6 6" /></svg>;
    case "plus":
      return <svg {...common}><path d="M12 5v14M5 12h14" /></svg>;
    case "schedule":
      return <svg {...common}><rect x="4" y="5" width="16" height="15" rx="1.5" /><path d="M8 3.5V7M16 3.5V7M4 10h16M8 14h3" /></svg>;
    default:
      return <svg {...common}><path d="M5 12h14M12 5v14" /></svg>;
  }
}

function CommandPalette({
  open, onClose, hits,
}: { open: boolean; onClose: () => void; hits: SearchHit[] }) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = needle ? hits.filter((h) => `${h.label} ${h.hint} ${h.group}`.toLowerCase().includes(needle)) : hits;
    return list.slice(0, 12);
  }, [hits, q]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-ink/35 p-4 sm:p-10" onClick={onClose}>
      <div className="mx-auto w-full max-w-xl overflow-hidden rounded-md border border-line bg-white shadow-[0_16px_40px_rgba(26,25,23,0.16)]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-line px-3">
          <Icon name="search" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search projects, bids, people, modules" className="min-h-12 w-full bg-transparent text-[15px] outline-none" />
          <kbd className="hidden rounded border border-line px-1.5 py-0.5 text-[11px] text-mut sm:inline">Esc</kbd>
        </div>
        <ul className="max-h-[min(60vh,420px)] overflow-y-auto py-1">
          {shown.map((hit) => (
            <li key={hit.id}>
              <Link href={hit.href} onClick={onClose} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-paper-2">
                <span>
                  <span className="block text-[14px] font-medium text-ink">{hit.label}</span>
                  <span className="block text-[12px] text-mut">{hit.hint}</span>
                </span>
                <span className="text-[11px] uppercase tracking-[0.12em] text-mut">{hit.group}</span>
              </Link>
            </li>
          ))}
          {!shown.length && <li className="px-4 py-6 text-[14px] text-mut">No matching records in the loaded workspace.</li>}
        </ul>
      </div>
    </div>
  );
}

export default function ShellFrame({
  profile, unread, sections, children, office, searchHits, notes, pending, actions,
}: {
  profile: ShellProfile;
  unread: number;
  sections: NavSection[];
  children: React.ReactNode;
  office: boolean;
  searchHits: SearchHit[];
  notes: NoteItem[];
  pending: PendingItem[];
  actions: { href: string; label: string }[];
}) {
  const pathname = usePathname();
  const params = useSearchParams();
  const search = params.toString();
  const [menuOpen, setMenuOpen] = useState(false);
  const collapsed = useSyncExternalStore(
    (onStoreChange) => {
      window.addEventListener("storage", onStoreChange);
      window.addEventListener("rosenex-sidebar", onStoreChange);
      return () => {
        window.removeEventListener("storage", onStoreChange);
        window.removeEventListener("rosenex-sidebar", onStoreChange);
      };
    },
    () => localStorage.getItem("rosenex.sidebar.collapsed") === "1",
    () => false,
  );
  const [palette, setPalette] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const active = useMemo(() => sections.find((section) => sectionActive(pathname, search, section)) ?? sections[0], [pathname, search, sections]);
  const primary = sections.slice(0, 4);
  const home = profile.role === "customer" ? "/portal" : profile.role === "employee" ? "/mobile" : "/dashboard";
  const pendingCount = pending.reduce((t, p) => t + p.count, 0);
  const badge = unread + pendingCount;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette(true);
      }
      if (e.key === "Escape") {
        setPalette(false);
        setNotesOpen(false);
        setProfileOpen(false);
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const toggleCollapsed = () => {
    try {
      localStorage.setItem("rosenex.sidebar.collapsed", collapsed ? "0" : "1");
      window.dispatchEvent(new Event("rosenex-sidebar"));
    } catch { /* ignore */ }
  };

  const nav = (compact: boolean, onNavigate?: () => void, dark = true) => (
    <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2 py-3" aria-label="Primary">
      {sections.map((section) => {
        const on = active?.id === section.id;
        const expanded = openGroups[section.id] ?? on;
        return (
          <div key={section.id}>
            <div className="flex items-center">
              <Link
                href={section.href}
                title={section.label}
                onClick={onNavigate}
                className={`flex min-h-10 flex-1 items-center gap-2.5 rounded-full px-2.5 text-[13.5px] font-medium transition ${on ? "bg-bronze text-white" : dark ? "text-[#F7F5F0] hover:bg-white/10" : "text-ink hover:bg-paper-2"} ${compact ? "justify-center px-0" : ""}`}
              >
                <Icon name={section.icon} />
                {!compact && <span className="truncate">{section.label}</span>}
              </Link>
              {!compact && section.links.length > 0 && (
                <button type="button" className={`ml-0.5 inline-flex h-8 w-8 items-center justify-center rounded-full ${dark ? "text-[#C9C2B4] hover:bg-white/10" : "text-mut hover:bg-paper-2"}`} aria-label={`${expanded ? "Collapse" : "Expand"} ${section.label}`} onClick={() => setOpenGroups((g) => ({ ...g, [section.id]: !expanded }))}>
                  <span className={`text-[11px] transition ${expanded ? "rotate-90" : ""}`}>▸</span>
                </button>
              )}
            </div>
            {!compact && expanded && section.links.map((link) => {
              const linkOn = pathMatches(pathname, search, link.href, link.match);
              return (
                <Link key={link.href + link.label} href={link.href} onClick={onNavigate} aria-current={linkOn ? "page" : undefined} className={`ml-8 flex min-h-9 items-center rounded-full px-2 text-[13px] ${linkOn ? (dark ? "font-medium text-white" : "font-medium text-ink") : dark ? "text-[#C9C2B4] hover:text-white" : "text-mut hover:text-ink"}`}>
                  {link.label}
                </Link>
              );
            })}
          </div>
        );
      })}
    </nav>
  );

  if (!office) {
    return (
      <div className="app-canvas flex min-h-full flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-[#fffdf9]/90 backdrop-blur">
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
                      <Link key={link.href} href={link.href} onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center px-9 text-[15px] text-mut hover:text-ink">{link.label}</Link>
                    ))}
                  </div>
                ))}
                <Link href="/account" onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center px-2 text-ink">Account</Link>
                <form action="/auth/signout" method="post" className="mt-2 px-2"><button className="btn w-full">Sign out</button></form>
              </div>
            </div>
          </div>
        )}
        <main className="wrap app-bottom-safe-crew flex-1 pt-8">{children}</main>
        <nav className="fixed inset-x-3 bottom-3 z-30 rounded-[22px] border border-line bg-[#fffdf9]/95 pb-[env(safe-area-inset-bottom)] shadow-[0_12px_32px_rgba(26,25,23,0.12)] backdrop-blur lg:hidden" aria-label="Mobile">
          <div className="flex">
            {primary.map((section) => {
              const on = active?.id === section.id;
              return (
                <Link key={section.id} href={section.href} className={`flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 text-[10px] font-medium leading-none ${on ? "text-bronze-deep" : "text-mut"}`}>
                  <Icon name={section.icon} />
                  <span className="max-w-full truncate whitespace-nowrap">{shortNavLabel(section.label)}</span>
                </Link>
              );
            })}
            <button type="button" className="flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 text-[10px] font-medium leading-none text-mut" onClick={() => setMenuOpen(true)}>
              <Icon name="more" />
              <span className="whitespace-nowrap">Menu</span>
            </button>
          </div>
        </nav>
      </div>
    );
  }

  const sidebarW = collapsed ? "lg:w-[72px]" : "lg:w-[248px]";

  return (
    <div className="app-canvas flex min-h-full flex-1">
      <aside className={`app-sidebar sticky top-0 hidden h-screen shrink-0 flex-col border-r transition-[width] duration-200 md:flex md:w-[72px] ${sidebarW}`}>
        <div className={`flex h-14 items-center border-b border-white/10 ${collapsed ? "justify-center px-2 lg:px-2" : "justify-between px-3"}`}>
          <Link href={home} className="min-w-0 text-[#F7F5F0]">
            <span className={`font-display font-medium tracking-[0.16em] ${collapsed ? "hidden lg:hidden" : "hidden lg:inline"} text-[15px]`}>ROSENEX</span>
            <span className={`font-display text-[13px] font-medium tracking-[0.12em] ${collapsed ? "lg:inline" : "lg:hidden"} md:inline`}>RX</span>
          </Link>
          <button type="button" onClick={toggleCollapsed} className="hidden h-8 w-8 items-center justify-center rounded-full text-[#C9C2B4] hover:bg-white/10 lg:inline-flex" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
            <span className={collapsed ? "rotate-180" : ""}><Icon name="collapse" /></span>
          </button>
        </div>
        <div className="hidden lg:flex lg:flex-1 lg:flex-col">{nav(collapsed)}</div>
        <div className="flex flex-1 flex-col lg:hidden">{nav(true)}</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden">
        <header className="sticky top-0 z-30 border-b border-line bg-[#fffdf9]/90 backdrop-blur">
          <div className="flex h-14 items-center gap-2 px-3 sm:px-5">
            <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-md hover:bg-paper-2 md:hidden" aria-label="Open menu" onClick={() => setMenuOpen(true)}>
              <Icon name="more" />
            </button>
            <Link href={home} className="font-display text-[15px] font-medium tracking-[0.16em] md:hidden">ROSENEX</Link>
            <button type="button" onClick={() => setPalette(true)} className="ml-auto hidden min-h-10 min-w-[220px] items-center gap-2 rounded-full border border-line bg-white px-3 text-[13px] text-mut hover:border-bronze/40 md:flex lg:min-w-[280px]">
              <Icon name="search" />
              <span className="flex-1 text-left">Search workspace</span>
              <kbd className="rounded border border-line bg-white px-1.5 py-0.5 text-[11px]">⌘K</kbd>
            </button>
            <button type="button" onClick={() => setPalette(true)} className="inline-flex h-10 w-10 items-center justify-center rounded-md hover:bg-paper-2 md:hidden" aria-label="Search">
              <Icon name="search" />
            </button>
            <div className="hidden items-center gap-1 lg:flex">
              {actions.map((a) => (
                <Link key={a.href} href={a.href} className="inline-flex min-h-9 items-center rounded-md px-2.5 text-[12.5px] font-medium text-ink hover:bg-paper-2">{a.label}</Link>
              ))}
            </div>
            <div className="relative">
              <button type="button" className="relative inline-flex h-10 w-10 items-center justify-center rounded-md hover:bg-paper-2" aria-label={`Notifications, ${badge} pending`} onClick={() => { setNotesOpen((v) => !v); setProfileOpen(false); }}>
                <Icon name="bell" />
                {badge > 0 && <span className="absolute right-1 top-1 min-w-4 rounded-full bg-bronze-deep px-1 text-center text-[10px] font-medium leading-4 text-white tabular-nums">{badge > 99 ? "99+" : badge}</span>}
              </button>
              {notesOpen && (
                <div className="absolute right-0 mt-1 w-[min(92vw,22rem)] overflow-hidden rounded-md border border-line bg-white shadow-[0_12px_32px_rgba(26,25,23,0.12)]">
                  <div className="flex items-center justify-between border-b border-line px-3 py-2">
                    <span className="text-[13px] font-medium">Notifications</span>
                    <Link href="/notifications" className="text-[12px] text-bronze-deep" onClick={() => setNotesOpen(false)}>View all</Link>
                  </div>
                  {pending.filter((p) => p.count > 0).map((p) => (
                    <Link key={p.href} href={p.href} onClick={() => setNotesOpen(false)} className="flex items-center justify-between border-b border-line px-3 py-2 text-[13px] hover:bg-paper-2">
                      <span>{p.label}</span>
                      <span className="tabular-nums font-medium text-bronze-deep">{p.count}</span>
                    </Link>
                  ))}
                  <ul className="max-h-72 overflow-y-auto">
                    {notes.map((n) => (
                      <li key={n.id} className={`border-b border-line px-3 py-2 ${n.read_at ? "opacity-70" : ""}`}>
                        {n.link ? <Link href={n.link} onClick={() => setNotesOpen(false)} className="block text-[13px] font-medium text-ink">{n.title}</Link> : <span className="block text-[13px] font-medium">{n.title}</span>}
                        {n.body && <p className="mt-0.5 line-clamp-2 text-[12px] text-mut">{n.body}</p>}
                      </li>
                    ))}
                    {!notes.length && !pendingCount && <li className="px-3 py-5 text-[13px] text-mut">No unread notifications or pending approvals.</li>}
                  </ul>
                </div>
              )}
            </div>
            <div className="relative">
              <button type="button" className="inline-flex h-10 items-center gap-2 rounded-md px-2 hover:bg-paper-2" onClick={() => { setProfileOpen((v) => !v); setNotesOpen(false); }}>
                <Icon name="user" />
                <span className="hidden max-w-[140px] truncate text-[13px] sm:inline">{profile.full_name || profile.email}</span>
              </button>
              {profileOpen && (
                <div className="absolute right-0 mt-1 w-64 overflow-hidden rounded-md border border-line bg-white py-1 shadow-[0_12px_32px_rgba(26,25,23,0.12)]">
                  <div className="border-b border-line px-3 py-2">
                    <div className="truncate text-[13px] font-medium">{profile.full_name || profile.email}</div>
                    <div className="text-[12px] text-mut">{profile.roleLabel}</div>
                    <div className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${profile.mfa === "aal2" ? "bg-[#E7EFEA] text-ok" : "bg-[#F4EDE3] text-bronze-deep"}`}>
                      {profile.mfa === "aal2" ? "Two-factor verified" : profile.mfa === "aal1" ? "Two-factor enrolled" : "Two-factor not enabled"}
                    </div>
                  </div>
                  <Link href="/account" onClick={() => setProfileOpen(false)} className="block px-3 py-2 text-[13px] hover:bg-paper-2">Account & settings</Link>
                  {(profile.role === "admin" || profile.role === "executive" || profile.role === "finance") && (
                    <Link href="/office/payroll" onClick={() => setProfileOpen(false)} className="block px-3 py-2 text-[13px] hover:bg-paper-2">Two-factor for payroll</Link>
                  )}
                  <form action="/auth/signout" method="post" className="border-t border-line px-3 py-2">
                    <button className="text-[13px] font-medium text-ink">Sign out</button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="app-main app-bottom-safe min-w-0 flex-1 overflow-x-hidden pt-6">{children}</main>
      </div>

      {menuOpen && (
        <div className="fixed inset-0 z-40 bg-ink/30 md:hidden" onClick={() => setMenuOpen(false)}>
          <div className="absolute inset-y-0 left-0 flex w-[min(100%,20rem)] flex-col bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex h-14 items-center justify-between border-b border-line px-4">
              <span className="font-display text-[15px] tracking-[0.16em]">ROSENEX</span>
              <button type="button" className="btn min-h-10 px-3" onClick={() => setMenuOpen(false)}>Close</button>
            </div>
            {nav(false, () => setMenuOpen(false), false)}
          </div>
        </div>
      )}

      <nav className="fixed inset-x-3 bottom-3 z-30 rounded-[22px] border border-line bg-[#fffdf9]/95 pb-[env(safe-area-inset-bottom)] shadow-[0_12px_32px_rgba(26,25,23,0.12)] backdrop-blur md:hidden" aria-label="Mobile">
        <div className="flex">
          {primary.map((section) => {
            const on = active?.id === section.id;
            return (
              <Link key={section.id} href={section.href} className={`flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 text-[10px] font-medium leading-none ${on ? "text-bronze-deep" : "text-mut"}`}>
                <Icon name={section.icon} />
                <span className="max-w-full truncate whitespace-nowrap">{shortNavLabel(section.label)}</span>
              </Link>
            );
          })}
          <button type="button" className="flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 text-[10px] font-medium leading-none text-mut" onClick={() => setMenuOpen(true)}>
            <Icon name="more" />
            <span className="whitespace-nowrap">Menu</span>
          </button>
        </div>
      </nav>

      {palette && <CommandPalette open={palette} onClose={() => setPalette(false)} hits={searchHits} />}
    </div>
  );
}
