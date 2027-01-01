import { requireRole } from "@/lib/auth";
import { COMMS_RESTRICTED } from "@/lib/crewAccess";
import RestrictedRecords from "@/components/RestrictedRecords";
import { loadComms } from "@/lib/comms";
import CommsView from "./CommsView";

export const metadata = { title: "Telephone & Communications · Rosenex" };

export default async function Communications() {
  const { supabase, profile } = await requireRole(["admin", "executive"]);
  if (profile.role !== "admin") {
    return <RestrictedRecords title="Telephone & Communications" detail={COMMS_RESTRICTED} />;
  }
  const data = await loadComms(supabase);
  return <CommsView data={data} now={new Date()} />;
}
