import Link from "next/link";
import { OFFICE, requireRole } from "@/lib/auth";
import { saveJob } from "../actions";

export default async function Jobs() {
  const { supabase } = await requireRole(OFFICE);
  const { data: jobs } = await supabase.from("jobs").select("*").order("active", { ascending: false }).order("name");
  return (
    <div className="max-w-4xl">
      <h1 className="h-page">Jobs</h1>
      <p className="mt-1 text-mut">Crews clock into active jobs. Bids set to Awarded or In progress are added here automatically.</p>
      <form action={saveJob} className="card mt-6 grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto_auto]">
        <label className="label">New job name<input name="name" required className="input" /></label>
        <label className="label">Location<input name="location" className="input" /></label>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="active" defaultChecked className="h-5 w-5" /> Active</label>
        <button className="btn-acc">Add job</button>
      </form>
      <div className="mt-6 space-y-2">{(jobs ?? []).map((j) => (
        <form key={j.id} action={saveJob} className="card grid items-end gap-3 p-3 sm:grid-cols-[1fr_1fr_auto_auto]">
          <input type="hidden" name="id" value={j.id} />
          <label className="label">Name<input name="name" defaultValue={j.name} className="input" /></label>
          <label className="label">Location<input name="location" defaultValue={j.location ?? ""} className="input" /></label>
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="active" defaultChecked={j.active} className="h-5 w-5" /> Active</label>
          <div className="flex gap-2"><button className="btn">Save</button>{j.bid_id && <Link href={`/office/bids/${j.bid_id}`} className="btn">Bid</Link>}</div>
        </form>
      ))}</div>
    </div>
  );
}
