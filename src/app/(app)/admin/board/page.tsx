import { requireRole } from "@/lib/auth";
import { fmtDateTime } from "@/lib/format";
import { deleteAnnouncement, postAnnouncement } from "../actions";

export default async function Board() {
  const { supabase } = await requireRole(["admin"]);
  const { data: posts } = await supabase.from("announcements").select("*").order("created_at", { ascending: false });
  return (
    <div className="max-w-3xl">
      <h1 className="h-page">Company board</h1>
      <p className="mt-1 text-mut">Announcements show on every crew member&apos;s time clock page: safety meetings, yard changes, holiday schedule.</p>
      <form action={postAnnouncement} className="card mt-6 grid gap-3">
        <label className="label">Title<input name="title" required className="input" placeholder="Tailgate safety meeting, Monday 6:45 AM" /></label>
        <label className="label">Details<textarea name="body" rows={4} className="input" /></label>
        <label className="flex items-center gap-2"><input type="checkbox" name="pinned" className="h-5 w-5" /> Pin to top</label>
        <div><button className="btn-acc">Post</button></div>
      </form>
      <div className="mt-6 space-y-3">{(posts ?? []).map((p) => (
        <article key={p.id} className="card">
          <div className="flex items-start justify-between gap-3">
            <div>{p.pinned && <span className="pill text-acc">Pinned</span>}<h2 className="text-xl font-bold text-navy">{p.title}</h2></div>
            <form action={deleteAnnouncement}><input type="hidden" name="id" value={p.id} /><button className="text-sm text-mut hover:text-acc">Delete</button></form>
          </div>
          {p.body && <p className="mt-1 whitespace-pre-wrap">{p.body}</p>}
          <p className="mt-2 text-[13px] text-mut">{fmtDateTime(p.created_at)}</p>
        </article>
      ))}</div>
    </div>
  );
}
