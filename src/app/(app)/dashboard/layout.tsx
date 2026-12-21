import { OFFICE, requireRole } from "@/lib/auth";

/** Authorize before the office shell renders so role redirects stay HTTP 307. */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  await requireRole(OFFICE);
  return children;
}
