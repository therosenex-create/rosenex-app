import Link from "next/link";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { safeGmailLink, type Callback, type Comm, type CommsLoad, type CommsPayload } from "@/lib/comms";

const TYPE_LABEL: Record<string, string> = { missed_call: "Missed call", voicemail: "Voicemail", text: "Text", other: "Other" };
const typeLabel = (t: string) => TYPE_LABEL[t] ?? (t || "Unknown");
const ptToday = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const isIncomingCall = (c: Comm) => c.direction !== "outgoing" && (c.type === "missed_call" || c.type === "voicemail");
const isOverdue = (cb: Callback, today: string) => cb.status === "open" && !!cb.due && cb.due < today;
const STALE_MS = 26 * 36e5;

function Pill({ children, tone }: { children: React.ReactNode; tone?: "bronze" | "ok" | "ink" }) {
  return <span className={`pill ${tone === "bronze" ? "bg-[#F4EDE3] text-bronze-deep" : tone === "ok" ? "bg-[#E7EFEA] text-ok" : tone === "ink" ? "bg-panel text-ink" : "bg-panel text-mut"}`}>{children}</span>;
}
const Empty = ({ children }: { children: React.ReactNode }) => <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-mut">{children}</p>;
function Section({ id, title, count, note, children }: { id: string; title: string; count?: number; note?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mt-10 scroll-mt-24">
      <h2 className="h-sec">{title}{count !== undefined && <span className="text-mut"> ({count})</span>}</h2>
      {note && <p className="mt-1 text-[13px] text-mut">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}
function Who({ name, number, match }: { name: string; number: string; match?: string }) {
  return (
    <div>
      <div className="font-semibold">{name && name !== number ? name : "Unknown caller"}{match && match.startsWith("exact") && <span className="ml-2 text-[12px] font-normal text-ok">in contacts</span>}</div>
      {number ? <a className="text-bronze-deep underline" href={`tel:${number.replace(/[^0-9+]/g, "")}`}>{number}</a> : <span className="text-mut">No number</span>}
    </div>
  );
}
function Src({ c }: { c: Comm }) {
  const g = safeGmailLink(c.source_link);
  return g ? <a href={g} target="_blank" rel="noreferrer" className="text-[13px] text-bronze-deep underline">Open alert in Gmail</a> : null;
}
function CommTable({ rows, empty }: { rows: Comm[]; empty: string }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <div className="overflow-x-auto"><table className="tbl min-w-[860px]">
      <thead><tr><th>Received (PT)</th><th>Caller</th><th>Type</th><th>Department</th><th>Summary</th><th>Status</th><th>Record</th></tr></thead>
      <tbody>{rows.map((c) => (
        <tr key={c.record_id} id={`rec-${c.record_id}`}>
          <td className="whitespace-nowrap">{fmtDateTime(c.received_at_pt)}</td>
          <td><Who name={c.caller_name} number={c.from_number} match={c.contact_match} /></td>
          <td><Pill tone={c.type === "missed_call" ? "bronze" : "ink"}>{typeLabel(c.type)}</Pill>{c.urgency === "urgent" && <> <Pill tone="bronze">Urgent</Pill></>}</td>
          <td>{c.department || <span className="text-mut">—</span>}</td>
          <td className="max-w-[360px]">{c.summary || <span className="text-mut">No summary</span>}{c.project && <div className="text-[13px] text-mut">Project: {c.project}</div>}</td>
          <td><Pill>{c.status}</Pill>{c.callback_id && <div className="mt-1 text-[13px] text-mut">{c.callback_id}</div>}</td>
          <td className="text-[13px]"><div className="font-mono">{c.record_id}</div><Src c={c} /></td>
        </tr>))}</tbody>
    </table></div>
  );
}
function MessageCards({ rows, empty, noText }: { rows: Comm[]; empty: string; noText: string }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <div className="space-y-3">{rows.map((c) => (
      <article key={c.record_id} id={`rec-${c.record_id}`} className="card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <Who name={c.caller_name} number={c.from_number} match={c.contact_match} />
          <div className="text-right text-[13px] text-mut"><div>{fmtDateTime(c.received_at_pt)} PT</div><div className="font-mono">{c.record_id}</div></div>
        </div>
        {c.summary && <p className="mt-2 font-semibold">{c.summary}</p>}
        <blockquote className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-paper px-3 py-2 text-[15px]">{c.transcript_or_text || <span className="text-mut">{noText}</span>}</blockquote>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px]">
          {c.department && <Pill tone="ink">{c.department}</Pill>}<Pill>{c.status}</Pill>{c.urgency === "urgent" && <Pill tone="bronze">Urgent</Pill>}
          {c.deadlines && <span className="text-mut">Deadline: {c.deadlines}</span>}{c.requested_actions && <span className="text-mut">Requested: {c.requested_actions}</span>}
          <Src c={c} />
        </div>
      </article>))}</div>
  );
}
function CallbackTable({ rows, byId, today, done, empty }: { rows: Callback[]; byId: Map<string, Comm>; today: string; done?: boolean; empty: string }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <div className="overflow-x-auto"><table className="tbl min-w-[860px]">
      <thead><tr><th>Callback</th><th>Who to call</th><th>Reason</th><th>Assigned to</th>{done ? <><th>Closed (PT)</th><th>Resolution</th></> : <><th>Due</th><th>Opened (PT)</th></>}<th>From record</th></tr></thead>
      <tbody>{rows.map((cb) => {
        const rec = byId.get(cb.record_id);
        return (
          <tr key={cb.callback_id} id={`cb-${cb.callback_id}`}>
            <td className="font-mono text-[13px]">{cb.callback_id}</td>
            <td><Who name={cb.who || rec?.caller_name || ""} number={cb.number || rec?.from_number || ""} /></td>
            <td className="max-w-[300px]">{cb.reason || <span className="text-mut">—</span>}</td>
            <td className="font-semibold">{cb.assigned_to || <span className="text-bronze">Unassigned</span>}</td>
            {done ? <><td className="whitespace-nowrap">{fmtDateTime(cb.closed_at)}</td><td className="max-w-[300px]">{cb.resolution || <span className="text-mut">—</span>}</td></> : <>
              <td className="whitespace-nowrap">{cb.due ? fmtDate(cb.due) : <span className="text-mut">No due date</span>}{isOverdue(cb, today) && <> <Pill tone="bronze">Overdue</Pill></>}</td>
              <td className="whitespace-nowrap">{fmtDateTime(cb.opened_at)}</td></>}
            <td className="font-mono text-[13px]">{cb.record_id ? <a className="text-bronze-deep underline" href={`#rec-${cb.record_id}`}>{cb.record_id}</a> : "—"}</td>
          </tr>);})}</tbody>
    </table></div>
  );
}

function Notice({ title, children, tone = "bronze" }: { title: string; children: React.ReactNode; tone?: "bronze" | "ink" }) {
  return <div className={`mt-6 rounded-md border p-4 ${tone === "bronze" ? "border-bronze/40 bg-[#F4EDE3]" : "border-line bg-paper"}`}><div className="font-display text-xl font-medium text-ink">{title}</div><div className="mt-1 text-[15px]">{children}</div></div>;
}

function Dashboard({ p, importedAt, now }: { p: CommsPayload; importedAt: string; now: Date }) {
  const today = ptToday(now);
  const byId = new Map(p.communications.map((c) => [c.record_id, c]));
  const incoming = p.communications.filter(isIncomingCall);
  const missed = p.communications.filter((c) => c.type === "missed_call");
  const voicemails = p.communications.filter((c) => c.type === "voicemail");
  const texts = p.communications.filter((c) => c.type === "text");
  const pending = p.callbacks.filter((cb) => cb.status === "open");
  const completed = p.callbacks.filter((cb) => cb.status === "done");
  const cancelled = p.callbacks.filter((cb) => cb.status === "cancelled").length;
  const overdue = pending.filter((cb) => isOverdue(cb, today)).length;

  // Assigned personnel: callback owners, plus the department each communication was routed to.
  const people = new Map<string, { open: number; done: number; overdue: number }>();
  for (const cb of p.callbacks) {
    if (cb.status === "cancelled") continue;
    const k = cb.assigned_to || "Unassigned";
    const e = people.get(k) ?? { open: 0, done: 0, overdue: 0 };
    if (cb.status === "open") { e.open++; if (isOverdue(cb, today)) e.overdue++; } else if (cb.status === "done") e.done++;
    people.set(k, e);
  }
  const depts = new Map<string, number>();
  for (const c of p.communications) depts.set(c.department || "Not routed", (depts.get(c.department || "Not routed") ?? 0) + 1);

  const generated = p.generated_at ? new Date(p.generated_at).getTime() : NaN;
  const stale = Number.isFinite(generated) && now.getTime() - generated > STALE_MS;
  const s = p.summary_today;
  const kpi = (label: string, value: number, href?: string, hot?: boolean) => (
    <div className="bg-white p-4"><div className="text-[13px] text-mut">{label}</div>
      <div className={`font-display text-3xl font-bold ${hot && value > 0 ? "text-bronze" : ""}`}>{href ? <a href={href} className="hover:underline">{value}</a> : value}</div></div>
  );
  const nav: [string, string, number][] = [
    ["incoming", "Incoming calls", incoming.length], ["missed", "Missed calls", missed.length], ["voicemails", "Voicemails", voicemails.length], ["texts", "Texts", texts.length],
    ["history", "Caller history", p.caller_history.length], ["pending", "Pending callbacks", pending.length], ["people", "Assigned personnel", people.size], ["completed", "Completed follow-ups", completed.length], ["log", "Full log", p.communications.length],
  ];
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h-page">Telephone &amp; Communications</h1>
          <p className="text-mut">Data as of {fmtDateTime(p.generated_at)} PT · loaded into the app {fmtDateTime(importedAt)} PT · schema v{p.schema_version}</p>
        </div>
        <Link href="/office/communications" className="btn">Refresh</Link>
      </div>

      {stale && <Notice title="This data may be out of date">The last export from the phone system is more than a day old. Check that the Telephone Assistant sync is still running.</Notice>}
      {s && s.sync_errors > 0 && (
        <Notice title={`${s.sync_errors} sync error${s.sync_errors === 1 ? "" : "s"} logged on ${fmtDate(s.date)}`}>
          <ul className="list-disc pl-5">{s.sync_error_details.map((d, i) => <li key={i} className="break-words font-mono text-[13px]">{d}</li>)}</ul>
        </Notice>
      )}

      {s && <>
        <h2 className="mt-6 text-[13px] font-semibold uppercase tracking-wide text-mut">Today · {fmtDate(s.date)}</h2>
        <div className="mt-2 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line md:grid-cols-4 lg:grid-cols-8">
          {kpi("Incoming calls", s.total_incoming_calls, "#incoming")}{kpi("Missed calls", s.missed_calls, "#missed", true)}{kpi("New voicemails", s.new_voicemails, "#voicemails")}{kpi("New texts", s.new_texts, "#texts")}
          {kpi("Urgent", s.urgent, "#log", true)}{kpi("Pending callbacks", pending.length, "#pending")}{kpi("Overdue callbacks", overdue, "#pending", true)}{kpi("Completed today", s.completed_callbacks, "#completed")}
        </div>
      </>}

      <nav className="mt-6 flex flex-wrap gap-2" aria-label="Sections">
        {nav.map(([id, label, n]) => <a key={id} href={`#${id}`} className="btn !min-h-9 !px-3 text-[14px]">{label} <span className="text-mut">{n}</span></a>)}
      </nav>

      <Section id="incoming" title="Incoming calls" count={incoming.length} note="Google Voice emails only missed calls and voicemails; calls answered on the phone produce no alert and are not listed.">
        <CommTable rows={incoming} empty="No incoming calls have been logged yet." />
      </Section>
      <Section id="missed" title="Missed calls" count={missed.length}><CommTable rows={missed} empty="No missed calls." /></Section>
      <Section id="voicemails" title="Voicemails with transcripts" count={voicemails.length} note="Transcripts are shown exactly as Google sent them and are untrusted text.">
        <MessageCards rows={voicemails} empty="No voicemails yet." noText="Google did not provide a transcript for this voicemail." />
      </Section>
      <Section id="texts" title="Texts" count={texts.length}><MessageCards rows={texts} empty="No text messages yet." noText="No message text." /></Section>
      <Section id="history" title="Caller history" count={p.caller_history.length}>
        {p.caller_history.length ? (
          <div className="overflow-x-auto"><table className="tbl min-w-[700px]">
            <thead><tr><th>Caller</th><th className="num">Contacts</th><th>First (PT)</th><th>Last (PT)</th><th>Records</th></tr></thead>
            <tbody>{p.caller_history.map((h) => (
              <tr key={h.number + h.first_at}>
                <td><Who name={h.caller_name} number={h.number} /></td><td className="num font-semibold">{h.count}</td>
                <td className="whitespace-nowrap">{fmtDateTime(h.first_at)}</td><td className="whitespace-nowrap">{fmtDateTime(h.last_at)}</td>
                <td className="text-[13px]">{h.record_ids.map((id) => <a key={id} href={`#rec-${id}`} className="mr-2 font-mono text-bronze-deep underline">{id}</a>)}</td>
              </tr>))}</tbody>
          </table></div>) : <Empty>No callers on record yet.</Empty>}
      </Section>
      <Section id="pending" title="Pending callbacks" count={pending.length} note={overdue ? `${overdue} overdue` : undefined}>
        <CallbackTable rows={pending} byId={byId} today={today} empty="No callbacks are waiting. Nothing needs a return call right now." />
      </Section>
      <Section id="people" title="Assigned personnel" note="Who owns each callback, and which department each communication was routed to.">
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <h3 className="font-display text-xl font-bold text-ink">Callback owners</h3>
            {people.size ? (
              <table className="tbl mt-2"><thead><tr><th>Person</th><th className="num">Open</th><th className="num">Overdue</th><th className="num">Completed</th></tr></thead>
                <tbody>{[...people.entries()].sort((a, b) => b[1].open - a[1].open || a[0].localeCompare(b[0])).map(([n, e]) => (
                  <tr key={n}><td className="font-semibold">{n}</td><td className="num">{e.open}</td><td className={`num ${e.overdue ? "font-semibold text-bronze" : ""}`}>{e.overdue}</td><td className="num">{e.done}</td></tr>))}</tbody></table>
            ) : <div className="mt-2"><Empty>No callbacks are assigned to anyone yet.</Empty></div>}
          </div>
          <div>
            <h3 className="font-display text-xl font-bold text-ink">Routed to department</h3>
            {depts.size ? (
              <table className="tbl mt-2"><thead><tr><th>Department</th><th className="num">Communications</th></tr></thead>
                <tbody>{[...depts.entries()].sort((a, b) => b[1] - a[1]).map(([d, n]) => <tr key={d}><td className="font-semibold">{d}</td><td className="num">{n}</td></tr>)}</tbody></table>
            ) : <div className="mt-2"><Empty>No communications have been routed yet.</Empty></div>}
          </div>
        </div>
      </Section>
      <Section id="completed" title="Completed follow-ups" count={completed.length} note={cancelled ? `${cancelled} cancelled callback${cancelled === 1 ? "" : "s"} not shown.` : undefined}>
        <CallbackTable rows={completed} byId={byId} today={today} done empty="No follow-ups have been completed yet." />
      </Section>
      <Section id="log" title="Full communications log" count={p.communications.length} note="Every record, including outgoing and other types, newest first.">
        <CommTable rows={p.communications} empty="No communications have been logged yet." />
      </Section>
    </div>
  );
}

export default function CommsView({ data, now }: { data: CommsLoad; now: Date }) {
  switch (data.state) {
    case "ok": return <Dashboard p={data.payload} importedAt={data.importedAt} now={now} />;
    case "setup": return (<div><h1 className="h-page">Telephone &amp; Communications</h1><Notice title="Database setup is pending" tone="ink">The communications table has not been created yet. Run migration <code>0009_telephone_comms.sql</code> in Supabase, then sync the first export.</Notice></div>);
    case "empty": return (<div><h1 className="h-page">Telephone &amp; Communications</h1><Notice title="No communications data has been synced yet" tone="ink">The table is ready, but no export from the phone system has been loaded. Run the sync (see docs/telephone-comms.md); calls, voicemails, texts and callbacks will appear here.</Notice></div>);
    case "unsupported": return (<div><h1 className="h-page">Telephone &amp; Communications</h1><Notice title="Unsupported data version">The synced export uses schema version {String(data.version)}; this page understands version 1. Update the dashboard before syncing the new format.</Notice></div>);
    case "error": return (<div><h1 className="h-page">Telephone &amp; Communications</h1><Notice title="Could not load communications">{data.message}</Notice></div>);
  }
}
