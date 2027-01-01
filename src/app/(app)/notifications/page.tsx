import { EVERYONE, requireRole } from "@/lib/auth";
import { fmtDateTime } from "@/lib/format";
import { markRead, openNotification } from "./actions";

type Note = { id: string; kind: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string };

export default async function Notifications() {
  const { supabase, profile } = await requireRole(EVERYONE, { skipMfa: true });
  const { data } = await supabase.from("notifications").select("*").eq("user_id", profile.id).order("created_at", { ascending: false }).limit(200);
  const list = (data ?? []) as Note[];
  const unread = list.filter((n) => !n.read_at).length;
  return (
    <div className="max-w-3xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="h-page">Notifications</h1><p className="text-mut">{unread} unread</p></div>
        {unread > 0 && <form action={markRead}><button className="btn">Mark all read</button></form>}
      </div>
      <ul className="mt-6 space-y-2">
        {list.map((n) => (
          <li key={n.id} className={`card flex flex-wrap items-start justify-between gap-3 p-4 ${n.read_at ? "opacity-70" : "border-l-4 border-l-bronze"}`}>
            <div className="min-w-0 flex-1">
              <b className="text-ink">{n.title}</b>
              {n.body && <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-[15px]">{n.body}</p>}
              <p className="mt-1 text-[13px] text-mut">{fmtDateTime(n.created_at)}</p>
            </div>
            <div className="flex gap-2">
              {n.link && <form action={openNotification}><input type="hidden" name="id" value={n.id} /><button className="btn-ink">Open</button></form>}
              {!n.read_at && <form action={markRead}><input type="hidden" name="id" value={n.id} /><button className="btn">Mark read</button></form>}
            </div>
          </li>
        ))}
        {!list.length && <li className="text-mut">No notifications yet. You&apos;ll see new inquiries, assignments, quote updates and announcements here.</li>}
      </ul>
    </div>
  );
}
