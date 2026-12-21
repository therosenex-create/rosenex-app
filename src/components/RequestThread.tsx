import type { SupabaseClient } from "@supabase/supabase-js";
import { fmtDateTime } from "@/lib/format";
import { postRequestMessage } from "@/app/(app)/portal/messages";

/** Message thread between the customer and Rosenex on one portal request. */
export default async function RequestThread({ supabase, requestId, meId, customerId }: { supabase: SupabaseClient; requestId: string; meId: string; customerId: string }) {
  const { data } = await supabase.from("request_messages").select("*").eq("request_id", requestId).order("created_at");
  const msgs = data ?? [];
  const ids = [...new Set(msgs.map((m) => m.author_id))];
  const { data: people } = ids.length ? await supabase.from("profiles").select("id,full_name,email").in("id", ids) : { data: [] };
  const name = (id: string) => (id === meId ? "You" : id === customerId ? (people?.find((p) => p.id === id)?.full_name || "Customer") : `${people?.find((p) => p.id === id)?.full_name || "Rosenex"} (Rosenex)`);
  return (
    <section id="messages" className="card mt-6">
      <h2 className="h-sec">Messages</h2>
      <ul className="mt-3 space-y-3">{msgs.map((m) => (
        <li key={m.id} className={`max-w-[85%] rounded-md px-4 py-3 ${m.author_id === meId ? "ml-auto bg-ink text-white" : "bg-panel"}`}>
          <div className={`text-[13px] ${m.author_id === meId ? "text-white/70" : "text-mut"}`}>{name(m.author_id)} · {fmtDateTime(m.created_at)}</div>
          <p className="whitespace-pre-wrap">{m.body}</p>
        </li>))}
        {!msgs.length && <li className="text-mut">No messages yet. Questions about scope, schedule or the quote go here.</li>}
      </ul>
      <form action={postRequestMessage} className="mt-4 flex flex-wrap items-end gap-2">
        <input type="hidden" name="request_id" value={requestId} />
        <label className="label min-w-[260px] flex-1">New message<textarea name="body" rows={2} maxLength={4000} required className="input" /></label>
        <button className="btn-ink">Send</button>
      </form>
    </section>
  );
}
