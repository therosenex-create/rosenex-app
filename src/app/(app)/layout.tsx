import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import { getSession } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { supabase, profile } = await getSession();
  if (!supabase || !profile) redirect("/login");
  if (!profile.active || profile.access_state === "disabled") redirect("/inactive");
  const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", profile.id).is("read_at", null);
  return <AppShell profile={profile} unread={count ?? 0}>{children}</AppShell>;
}
