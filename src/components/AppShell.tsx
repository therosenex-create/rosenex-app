import ShellFrame, { type NavSection } from "@/components/ShellFrame";
import { ROLE_LABEL, type Profile, type Role } from "@/lib/auth";

function officeSections(role: Role): NavSection[] {
  const finance = role === "admin" || role === "executive" || role === "finance";
  const books = finance;
  const adminish = role === "admin" || role === "executive";
  const sections: NavSection[] = [
    { id: "overview", label: "Overview", href: "/dashboard", icon: "overview", links: [] },
    {
      id: "projects",
      label: "Projects",
      href: "/office/projects",
      icon: "projects",
      links: [
        { href: "/office/projects", label: "Projects", match: ["/projects"] },
        { href: "/tasks", label: "Tasks" },
        { href: "/office/bids", label: "Bid Desk" },
        ...(role === "finance" ? [] : [{ href: "/office/inquiries", label: "Inquiries" }]),
        { href: "/office/requests", label: "Portal requests" },
      ],
    },
    {
      id: "field",
      label: "Field",
      href: "/office/schedule",
      icon: "field",
      links: [
        { href: "/office/schedule", label: "Schedule" },
        { href: "/office/time", label: "Crew time" },
        { href: "/office/timesheets", label: "Timesheets" },
        { href: "/approvals", label: "Approvals" },
        { href: "/crew", label: "My time clock" },
        { href: "/timesheets", label: "My timesheets" },
      ],
    },
    {
      id: "finance",
      label: "Finance",
      href: books ? "/office/accounting" : "/office/finance",
      icon: "finance",
      links: [
        ...(books ? [{ href: "/office/accounting", label: "Accounting" }, { href: "/office/payments", label: "Payments" }] : []),
        { href: "/office/finance", label: "Job finance" },
        ...(books ? [{ href: "/office/payroll", label: "Payroll files" }] : []),
      ],
    },
    {
      id: "compliance",
      label: "Compliance",
      href: finance ? "/office/dir" : "/office/safety",
      icon: "compliance",
      links: [
        ...(adminish || role === "finance" ? [{ href: "/office/compliance", label: "Compliance" }] : []),
        ...(finance ? [{ href: "/office/dir", label: "DIR" }] : []),
        { href: "/office/safety", label: "Safety" },
      ],
    },
    {
      id: "people",
      label: "People",
      href: "/office/people",
      icon: "people",
      links: [
        { href: "/office/people", label: role === "project_manager" || role === "finance" ? "Directory" : "People" },
        { href: "/board", label: "Board" },
        ...(adminish ? [{ href: "/office/communications", label: "Phone & messages" }, { href: "/office/audit", label: "Audit log" }] : []),
        { href: "/documents", label: "My documents" },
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

export default function AppShell({ profile, unread, children }: { profile: Profile; unread: number; children: React.ReactNode }) {
  const sections = profile.access_state === "former"
    ? FORMER
    : profile.role === "customer"
      ? CUSTOMER
      : profile.role === "employee"
        ? EMPLOYEE
        : officeSections(profile.role);
  const roleLabel = profile.role === "customer" ? "Customer portal" : ROLE_LABEL[profile.role];
  return (
    <ShellFrame
      profile={{ role: profile.role, full_name: profile.full_name, email: profile.email, roleLabel }}
      unread={unread}
      sections={sections}
    >
      {children}
    </ShellFrame>
  );
}
