import { notFound } from "next/navigation";
import { OFFICE, requireRole } from "@/lib/auth";
import type { Bid } from "@/lib/bid";
import BidEditor from "./BidEditor";

export default async function BidPage({ params }: PageProps<"/office/bids/[id]">) {
  const { id } = await params;
  const { supabase } = await requireRole(OFFICE);
  const { data } = await supabase.from("bids").select("*").eq("id", id).single<Bid>();
  if (!data) notFound();
  const { data: job } = await supabase.from("jobs").select("id,name").eq("bid_id", id).maybeSingle();
  return <BidEditor key={data.id} projectId={job?.id ?? null} initial={{ ...data, items: data.items ?? [], addenda: data.addenda ?? [], checklist: data.checklist ?? {}, takeoff_notes: data.takeoff_notes ?? "", quote_log: data.quote_log ?? [] }} />;
}
