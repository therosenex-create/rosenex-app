import { Suspense } from "react";
import ShellFrame, { type NavSection, type NoteItem, type PendingItem, type SearchHit } from "@/components/ShellFrame";
import { ROLE_LABEL, type Profile, type Role } from "@/lib/auth";

function officeSections(role: Role): NavSection[] {
  const finance = role === "admin" || role === "executive" || role === "finance";
  const adminish = role === "admin" || role === "executive";
  const sections: NavSection[] = [
    { id: "overview", label: "Executive Overview", href: "/dashboard", icon: "overview", links: [] },
    {
      id: "projects",
      label: "Projects",
      href: "/office/projects",
      icon: "projects",
      links: [
        { href: "/office/projects", label: "All projects", match: ["/projects"] },
        { href: "/tasks", label: "Tasks" },
        { href: "/office/requests", label: "Portal requests" },
      ],
    },
    {
      id: "bids",
      label: "Bids & Estimating",
      href: role === "finance" ? "/office/bids" : "/office/inquiries",
      icon: "bids",
      links: [
        ...(role === "finance" ? [] : [
          { href: "/office/inquiries", label: "Inquiries" },
          { href: "/office/inquiries?status=Quoting", label: "Quoting" },
          { href: "/office/inquiries?status=Won", label: "Awarded inquiries" },
        ]),
        { href: "/office/bids", label: "Bid Desk" },
        { href: "/office/bids?show=open", label: "Active bids" },
        { href: "/office/bids?show=Submitted", label: "Submitted" },
        { href: "/office/bids?show=Awarded", label: "Awarded" },
      ],
    },
    {
      id: "field",
      label: "Field Operations",
      href: "/office/schedule",
      icon: "field",
      links: [
        { href: "/office/schedule", label: "Schedule" },
        { href: "/office/time", label: "Crew time" },
        { href: "/tasks", label: "Tasks" },
        { href: "/office/timesheets", label: "Timesheets" },
        { href: "/approvals", label: "Approvals" },
        { href: "/crew", label: "My time clock" },
        { href: "/timesheets", label: "My timesheets" },
      ],
    },
    {
      id: "finance",
      label: "Finance",
      href: finance ? "/office/accounting" : "/office/finance",
      icon: "finance",
      links: [
        ...(finance ? [{ href: "/office/accounting", label: "Accounting" }, { href: "/office/payments", label: "Payments" }, { href: "/office/payroll", label: "Payroll" }] : []),
        { href: "/office/finance", label: "Job finance" },
      ],
    },
    {
      id: "compliance",
      label: "Compliance",
      href: finance ? "/office/dir" : "/office/safety",
      icon: "compliance",
      links: [
        ...(finance ? [{ href: "/office/dir", label: "DIR" }] : []),
        { href: "/office/safety", label: "Safety" },
        ...(adminish || role === "finance" || role === "project_manager" ? [{ href: "/office/compliance", label: "Company compliance" }] : []),
      ],
    },
    {
      id: "people",
      label: "People & HR",
      href: "/office/people",
      icon: "people",
      links: [
        { href: "/office/people", label: role === "project_manager" || role === "finance" ? "Directory" : "People" },
        { href: "/board", label: "Board" },
        ...(adminish ? [{ href: "/office/communications", label: "Phone & messages" }, { href: "/office/audit", label: "Audit log" }] : []),
      ],
    },
    {
      id: "docs",
      label: "Documents",
      href: "/documents",
      icon: "docs",
      links: [
        { href: "/documents", label: "My documents" },
        { href: "/office/compliance", label: "Company documents" },
      ],
    },
    {
      id: "reports",
      label: "Reports",
      href: finance ? "/office/accounting?tab=reports" : "/office/finance",
      icon: "reports",
      links: finance
        ? [{ href: "/office/accounting?tab=reports", label: "Financial reports" }, { href: "/office/audit", label: "Audit log" }].filter((l) => l.href !== "/office/audit" || adminish)
        : [{ href: "/office/finance", label: "Job finance" }],
    },
    {
      id: "settings",
      label: "Settings",
      href: "/account",
      icon: "settings",
      links: [
        { href: "/account", label: "Profile & password" },
        { href: "/notifications", label: "Notifications" },
      ],
    },
  ];
  return sections;
}

const EMPLOYEE: NavSection[] = [
  { id: "work", label: "Work", href: "/crew", icon: "work", links: [] },
  { id: "docs", label: "Documents", href: "/documents", icon: "docs", links: [] },
  { id: "time", label: "Time", href: "/timesheets", icon: "time", links: [] },
  { id: "tasks", label: "Tasks", href: "/tasks", icon: "tasks", links: [] },
  {
    id: "more",
    label: "More",
    href: "/approvals",
    icon: "requests",
    links: [
      { href: "/approvals", label: "Requests" },
      { href: "/board", label: "Board" },
      { href: "/office/people", label: "Directory" },
    ],
  },
];

const CUSTOMER: NavSection[] = [
  { id: "requests", label: "Requests", href: "/portal", icon: "requests", links: [] },
  { id: "new", label: "New request", href: "/portal/new", icon: "docs", links: [] },
];

const FORMER: NavSection[] = [
  { id: "docs", label: "Documents", href: "/documents", icon: "docs", links: [] },
];

export default function AppShell({
  profile, unread, children, searchHits = [], notes = [], pending = [], mfa = "none",
}: {
  profile: Profile;
  unread: number;
  children: React.ReactNode;
  searchHits?: SearchHit[];
  notes?: NoteItem[];
  pending?: PendingItem[];
  mfa?: "aal2" | "aal1" | "none";
}) {
  const office = profile.access_state !== "former" && profile.role !== "customer" && profile.role !== "employee";
  const sections = profile.access_state === "former"
    ? FORMER
    : profile.role === "customer"
      ? CUSTOMER
      : profile.role === "employee"
        ? EMPLOYEE
        : officeSections(profile.role);
  const roleLabel = profile.role === "customer" ? "Customer portal" : ROLE_LABEL[profile.role];
  const finance = profile.role === "admin" || profile.role === "executive" || profile.role === "finance";
  const actions = office
    ? [
        ...(profile.role === "finance" ? [] : [{ href: "/office/inquiries/new", label: "New inquiry" }]),
        { href: "/office/projects", label: "New project" },
        { href: "/office/schedule", label: "Schedule" },
        ...(finance ? [{ href: "/office/accounting", label: "Accounting" }] : []),
      ]
    : [];
  return (
    <Suspense fallback={<div className="app-canvas min-h-full flex-1" />}>
      <ShellFrame
        profile={{ role: profile.role, full_name: profile.full_name, email: profile.email, roleLabel, mfa }}
        unread={unread}
        sections={sections}
        office={office}
        searchHits={searchHits}
        notes={notes}
        pending={pending}
        actions={actions}
      >
        {children}
      </ShellFrame>
    </Suspense>
  );
}
