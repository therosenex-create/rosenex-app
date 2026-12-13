import { requireRole } from "@/lib/auth";
import { loadComms } from "@/lib/comms";
import CommsView from "./CommsView";

export const metadata = { title: "Telephone & Communications · Rosenex" };

export default async function Communications() {
  const { supabase } = await requireRole(["admin", "executive"]);
  const data = await loadComms(supabase);
  return <CommsView data={data} now={new Date()} />;
}
