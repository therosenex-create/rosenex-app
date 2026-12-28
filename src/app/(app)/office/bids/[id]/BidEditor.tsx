"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { BID_STATUSES, CHECKLIST, LIB, UNITS, bidAmountsEntered, calc, num, uid, type Bid, type Item } from "@/lib/bid";
import { money } from "@/lib/format";
import { deleteBid, duplicateBid, syncJobForBid } from "../../actions";

const today = () => new Date().toLocaleDateString("en-CA");

export default function BidEditor({ initial, projectId }: { initial: Bid; projectId: string | null }) {
  const [b, setB] = useState<Bid>(initial);
  const [saved, setSaved] = useState("Saved");
  const [undo, setUndo] = useState<{ item: Item; k: number } | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [toast, setToast] = useState("");
  const [, start] = useTransition();
  const first = useRef(true);
  const lastStatus = useRef(initial.status);
  const c = useMemo(() => calc(b), [b]);

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setSaved("Saving…");
    const t = setTimeout(async () => {
      const { id, updated_at: _u, ...rest } = b;
      void _u;
      const { error } = await createClient().from("bids").update({ ...rest, eng_estimate: rest.eng_estimate === null || String(rest.eng_estimate) === "" ? null : num(rest.eng_estimate), updated_at: new Date().toISOString() }).eq("id", id);
      setSaved(error ? `Not saved: ${error.message}` : "Saved");
      if (!error && lastStatus.current !== b.status) { lastStatus.current = b.status; start(() => syncJobForBid(id)); }
    }, 700);
    return () => clearTimeout(t);
  }, [b]);

  const set = <K extends keyof Bid>(k: K, v: Bid[K]) => setB((x) => ({ ...x, [k]: v }));
  const setItem = (k: number, patch: Partial<Item>) => setB((x) => ({ ...x, items: x.items.map((it, i) => (i === k ? { ...it, ...patch } : it)) }));
  const addItem = (it: Partial<Item>) => setB((x) => ({ ...x, items: [...x.items, { id: uid(), desc: "", unit: "EA", qty: 0, cost: 0, allow: false, ...it }] }));
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(""), 4000); };

  const sheet = (sep: string) => {
    const q = (v: unknown) => { const s = String(v); return sep === "," && /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s.replace(/\t/g, " "); };
    const L: unknown[][] = [["Item No.", "Description", "Unit", "Est. Qty", "Unit Price", "Extended Amount"]];
    b.items.forEach((i, k) => L.push([k + 1, i.desc, i.unit, num(i.qty), c.rows[k].u.toFixed(2), c.rows[k].ext.toFixed(2)]));
    L.push(["", "Total Bid", "", "", "", bidAmountsEntered(b) ? c.total.toFixed(2) : "Not entered"]);
    return L.map((r) => r.map(q).join(sep)).join("\n");
  };
  const summary = () => {
    const m = b.markups; const un = b.addenda.filter((a) => !a.ack).length;
    const shown = (v: number) => bidAmountsEntered(b) ? money(v) : "Not entered";
    return `${b.name}\n${b.agency ?? ""}${b.bid_no ? ` · Bid No. ${b.bid_no}` : ""}\nBid due: ${b.due_date ?? "TBD"} ${b.due_time ?? ""}\n\nDirect cost: ${shown(c.D)}\nContingency (${num(m.cont)}%): ${shown(c.C)}\nOverhead (${num(m.oh)}%): ${shown(c.OH)}\nProfit (${num(m.profit)}%): ${shown(c.P)}\nBond & insurance (${num(m.bond)}%): ${shown(c.B)}\nAllowances: ${shown(c.A)}\nTotal bid: ${shown(c.total)}${num(b.eng_estimate) ? `\nEngineer's estimate: ${money(num(b.eng_estimate), 0)}` : ""}\n\nAddenda: ${b.addenda.length} logged${un ? `, ${un} NOT acknowledged` : ", all acknowledged"}\nChecklist: ${CHECKLIST.filter(([k]) => b.checklist[k]).length}/${CHECKLIST.length} complete`;
  };
  const copy = async (t: string, m: string) => { try { await navigator.clipboard.writeText(t); flash(m); } catch { flash("Copy was blocked by the browser."); } };
  const download = () => {
    const url = URL.createObjectURL(new Blob([sheet(",")], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = `${(b.bid_no || b.name).replace(/[^\w-]+/g, "_")}_bid_sheet.csv`; a.click(); URL.revokeObjectURL(url);
  };

  const ee = num(b.eng_estimate);
  const un = b.addenda.filter((a) => !a.ack).length;
  const field = (k: keyof Bid, label: string, type = "text") => (
    <label className="label">{label}<input type={type} className="input" value={(b[k] as string | number | null) ?? ""} onChange={(e) => set(k, e.target.value as never)} /></label>
  );
  const entered = bidAmountsEntered(b);
  const shown = (v: number) => entered ? money(v) : "Not entered";
  const R = (l: string, v: number, e?: string) => (
    <div className="flex justify-between gap-3 border-b border-white/10 py-1.5 text-[15px]"><span>{l}{e && <em className="block text-[13px] not-italic text-white/60">{e}</em>}</span><span className="whitespace-nowrap tabular-nums">{shown(v)}</span></div>
  );

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/office/bids" className="text-sm font-semibold text-bronze-deep">← All bids</Link>
        <span className="text-sm text-mut">{saved}</span>
      </div>
      <h1 className="h-page mt-2">{b.name || "Untitled bid"}</h1>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {field("name", "Project name")}{field("agency", "Agency / owner")}{field("bid_no", "Bid / PlanetBids no.")}{field("location", "Location")}
        {field("due_date", "Bid due date", "date")}{field("due_time", "Bid due time")}
        <label className="label">Status<select className="input" value={b.status} onChange={(e) => set("status", e.target.value)}>{BID_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
        {field("estimator", "Estimator")}{field("eng_estimate", "Engineer's estimate ($)")}
      </div>
      {["Awarded", "In progress"].includes(b.status) && (
        <p className="mt-2 text-sm text-ok">
          {projectId ? <>This bid is an active job. <Link href={`/projects/${projectId}`} className="font-semibold underline">Open the project</Link>.</> : "Awarded. Save the bid to create the project crews can clock into."}
        </p>
      )}

      <div className="mt-8 grid gap-6 2xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 className="h-sec">Bid schedule</h2>
            <div className="flex flex-wrap gap-2">
              <select className="input w-full max-w-full sm:w-auto sm:max-w-[280px]" value="" onChange={(e) => { const l = LIB[Number(e.target.value)]; if (l) addItem({ desc: l[0], unit: l[1], qty: l[1] === "LS" ? 1 : 0, cost: l[2] }); }}>
                <option value="">Add from price list…</option>{LIB.map((l, k) => <option key={k} value={k}>{l[0]} ({l[1]}, {money(l[2])})</option>)}
              </select>
              <button className="btn" onClick={() => addItem({})}>Add line</button>
              <button className="btn" onClick={() => addItem({ desc: "Allowance: ", unit: "LS", qty: 1, allow: true })}>Add allowance</button>
            </div>
          </div>
          <p className="mt-2 text-[13px] text-mut">Enter direct unit costs. Bid unit prices are built up with the markups on the right; allowances carry at face value. Price-list costs are 2025–26 Southern California starting points with prevailing wage labor. Replace them with your own numbers.</p>
          <div className="mt-3 grid gap-3 md:hidden">
            {b.items.map((it, k) => (
              <article key={it.id} className="card grid gap-3">
                <div className="flex items-center justify-between gap-2">
                  <b>Line {k + 1}</b>
                  <button className="px-2 text-mut" aria-label={`Delete line ${k + 1}`} onClick={() => { setUndo({ item: it, k }); setB((x) => ({ ...x, items: x.items.filter((_, i) => i !== k) })); flash("Line deleted."); }}>Delete</button>
                </div>
                <label className="label">Description<input className="input" value={it.desc} onChange={(e) => setItem(k, { desc: e.target.value })} /></label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="label">Unit<select className="input" value={it.unit} onChange={(e) => setItem(k, { unit: e.target.value })}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></label>
                  <label className="label">Est. qty<input className="input text-right" inputMode="decimal" value={it.qty} onChange={(e) => setItem(k, { qty: e.target.value })} /></label>
                  <label className="label">Unit cost<input className="input text-right" inputMode="decimal" value={it.cost} onChange={(e) => setItem(k, { cost: e.target.value })} /></label>
                  <div><div className="label">Bid unit</div><div className="mt-1 tabular-nums">{entered ? money(c.rows[k].u) : "Not entered"}</div></div>
                  <div><div className="label">Extended</div><div className="mt-1 tabular-nums">{entered ? money(c.rows[k].ext) : "Not entered"}</div></div>
                </div>
              </article>
            ))}
            {!b.items.length && <p className="rounded-[20px] border border-dashed border-line px-4 py-6 text-center text-[14px] text-mut">No line items. Add from the price list or add a blank line.</p>}
            <div className="flex items-center justify-between rounded-[20px] border border-line bg-white px-4 py-3 font-bold">
              <span>Total bid</span>
              <span className="tabular-nums">{shown(c.total)}</span>
            </div>
          </div>
          <div className="mt-3 hidden min-w-0 overflow-x-auto md:block">
            <table className="tbl min-w-[860px] text-sm">
              <colgroup>
                <col className="w-12" />
                <col />
                <col className="w-16" />
                <col className="w-20" />
                <col className="w-24" />
                <col className="w-28" />
                <col className="w-28" />
                <col className="w-10" />
              </colgroup>
              <thead><tr><th>Item</th><th>Description</th><th>Unit</th><th className="num">Est. qty</th><th className="num">Unit cost</th><th className="num">Bid unit</th><th className="num">Extended</th><th /></tr></thead>
              <tbody>
                {b.items.map((it, k) => (
                  <tr key={it.id} className={it.allow ? "bg-paper" : ""}>
                    <td>{k + 1}</td>
                    <td><input className="input min-h-9 w-full py-1" value={it.desc} onChange={(e) => setItem(k, { desc: e.target.value })} aria-label="Description" /></td>
                    <td><select className="input min-h-9 w-[76px] px-1 py-1" value={it.unit} onChange={(e) => setItem(k, { unit: e.target.value })}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></td>
                    <td><input className="input min-h-9 w-24 py-1 text-right" inputMode="decimal" value={it.qty} onChange={(e) => setItem(k, { qty: e.target.value })} aria-label="Quantity" /></td>
                    <td><input className="input min-h-9 w-24 py-1 text-right" inputMode="decimal" value={it.cost} onChange={(e) => setItem(k, { cost: e.target.value })} aria-label={it.allow ? "Allowance amount" : "Unit cost"} /></td>
                    <td className="num">{entered ? money(c.rows[k].u) : "Not entered"}</td><td className="num">{entered ? money(c.rows[k].ext) : "Not entered"}</td>
                    <td><button className="px-2 text-mut hover:text-bronze" aria-label={`Delete line ${k + 1}`} onClick={() => { setUndo({ item: it, k }); setB((x) => ({ ...x, items: x.items.filter((_, i) => i !== k) })); flash("Line deleted."); }}>✕</button></td>
                  </tr>
                ))}
                {!b.items.length && <tr><td colSpan={8} className="py-8 text-center text-mut">No line items. Add from the price list or add a blank line.</td></tr>}
              </tbody>
              <tfoot><tr><td colSpan={6} className="border-t-2 border-ink font-bold">Total bid</td><td className="num border-t-2 border-ink font-bold">{shown(c.total)}</td><td className="border-t-2 border-ink" /></tr></tfoot>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn" onClick={() => copy(sheet("\t"), "Bid sheet copied. Paste into Excel or the bid form.")}>Copy bid sheet</button>
            <button className="btn" onClick={() => copy(summary(), "Bid summary copied.")}>Copy bid summary</button>
            <button className="btn" onClick={download}>Download CSV</button>
          </div>

          <section className="card mt-6">
            <div className="flex items-center justify-between"><h2 className="h-sec">Addenda</h2>
              <button className="btn" onClick={() => set("addenda", [...b.addenda, { id: uid(), no: b.addenda.length + 1, date: today(), summary: "", ack: false }])}>Log addendum</button></div>
            {b.addenda.length ? (
              <div className="mt-3 space-y-2">{b.addenda.map((a, k) => {
                const upd = (p: Partial<typeof a>) => set("addenda", b.addenda.map((x, i) => (i === k ? { ...x, ...p } : x)));
                return (
                  <div key={a.id} className="grid grid-cols-[64px_150px_1fr_auto_auto] items-center gap-2 max-md:grid-cols-2">
                    <input className="input" value={a.no} onChange={(e) => upd({ no: e.target.value })} aria-label="Addendum no." />
                    <input className="input" type="date" value={a.date} onChange={(e) => upd({ date: e.target.value })} aria-label="Issued" />
                    <input className="input max-md:col-span-2" value={a.summary} placeholder="Summary of change" onChange={(e) => upd({ summary: e.target.value })} />
                    <label className="flex items-center gap-2 whitespace-nowrap text-sm"><input type="checkbox" className="h-5 w-5" checked={a.ack} onChange={(e) => upd({ ack: e.target.checked })} /> On bid form</label>
                    <button className="px-2 text-mut hover:text-bronze" aria-label="Remove addendum" onClick={() => set("addenda", b.addenda.filter((_, i) => i !== k))}>✕</button>
                  </div>);
              })}</div>
            ) : <p className="mt-2 text-mut">No addenda logged. Check PlanetBids for new addenda before bid day.</p>}
            {un > 0 && <div className="mt-3 rounded border-l-4 border-bronze bg-paper p-3 text-[15px]">{un} addend{un > 1 ? "a" : "um"} not acknowledged. An unacknowledged addendum can make the bid nonresponsive.</div>}
          </section>

          <section className="card mt-6">
            <h2 className="h-sec">Pre-bid checklist</h2>
            <div className="mt-2 grid gap-x-6 sm:grid-cols-2">{CHECKLIST.map(([k, l]) => (
              <label key={k} className="flex min-h-10 items-center gap-2 text-[15px]"><input type="checkbox" className="h-5 w-5" checked={!!b.checklist[k]} onChange={(e) => set("checklist", { ...b.checklist, [k]: e.target.checked })} />{l}</label>
            ))}</div>
            <p className="mt-2 text-[13px] text-mut">{CHECKLIST.filter(([k]) => b.checklist[k]).length} of {CHECKLIST.length} complete</p>
          </section>

          <section className="card mt-6">
            <h2 className="h-sec">Takeoff notes</h2>
            <textarea className="input mt-2" rows={3} value={b.takeoff_notes ?? ""} onChange={(e) => set("takeoff_notes", e.target.value)} placeholder="Quantities measured from plans. These stay with this bid." />
          </section>
          <section className="card mt-6">
            <div className="flex items-center justify-between"><h2 className="h-sec">Quotes</h2>
              <button className="btn" onClick={() => set("quote_log", [...(b.quote_log ?? []), { id: uid(), vendor: "", item: "", amount: "", notes: "" }])}>Log quote</button></div>
            {(b.quote_log ?? []).map((q, k) => (
              <div key={q.id} className="mt-3 grid gap-2 sm:grid-cols-4">
                <input className="input" placeholder="Vendor" value={q.vendor} onChange={(e) => set("quote_log", (b.quote_log ?? []).map((x, i) => i === k ? { ...x, vendor: e.target.value } : x))} />
                <input className="input" placeholder="Item" value={q.item} onChange={(e) => set("quote_log", (b.quote_log ?? []).map((x, i) => i === k ? { ...x, item: e.target.value } : x))} />
                <input className="input" placeholder="Amount" value={q.amount} onChange={(e) => set("quote_log", (b.quote_log ?? []).map((x, i) => i === k ? { ...x, amount: e.target.value } : x))} />
                <input className="input" placeholder="Notes" value={q.notes} onChange={(e) => set("quote_log", (b.quote_log ?? []).map((x, i) => i === k ? { ...x, notes: e.target.value } : x))} />
              </div>
            ))}
            {!(b.quote_log ?? []).length && <p className="mt-2 text-mut">No vendor or sub quotes logged on this bid yet.</p>}
          </section>
          <section className="card mt-6">
            <h2 className="h-sec">Notes</h2>
            <textarea className="input mt-2" rows={4} value={b.notes ?? ""} onChange={(e) => set("notes", e.target.value)} placeholder="Scope notes, exclusions, site walk, sub quotes" />
          </section>

          <div className="mt-6 flex flex-wrap gap-2">
            <button className="btn" onClick={() => start(() => duplicateBid(b.id))}>Duplicate bid</button>
            <button className={`btn ${confirmDel ? "border-bronze text-bronze" : ""}`} onClick={() => (confirmDel ? start(() => deleteBid(b.id)) : setConfirmDel(true))}>{confirmDel ? "Press again to delete permanently" : "Delete bid"}</button>
          </div>
        </div>

        <aside className="h-fit rounded-2xl bg-ink p-5 text-white xl:sticky xl:top-4">
          <h3 className="text-2xl font-bold">How the bid adds up</h3>
          <div className="mt-2">
            {R("1. Direct cost", c.D, `Σ qty × unit cost, ${b.items.filter((i) => !i.allow).length} items`)}
            {R("2. Contingency", c.C, `${num(b.markups.cont)}% × line 1`)}
            {R("3. Overhead", c.OH, `${num(b.markups.oh)}% × (1+2)`)}
            {R("4. Profit", c.P, `${num(b.markups.profit)}% × (1+2+3)`)}
            {R("5. Bond & insurance", c.B, `${num(b.markups.bond)}% × (1–4)`)}
            {R("Marked-up base", c.base, `Markup factor ${c.f.toFixed(4)} applied to each unit cost`)}
            {R("6. Allowances", c.A, "Carried at face value, no markup")}
            {Math.abs(c.round) >= 0.01 && R("Unit-price rounding", c.round, "From rounding bid unit prices to the cent")}
          </div>
          <div className="mt-4 font-display text-[44px] font-bold leading-none">{shown(c.total)}</div>
          <div className="text-[13px] text-white/70">{entered ? `Total bid${c.D ? ` · margin over direct cost ${(((c.total - c.A - c.D) / (c.total - c.A || 1)) * 100).toFixed(1)}%` : ""}` : "No amounts entered"}</div>
          {ee > 0 && <div className="mt-3 flex justify-between border-t border-white/10 pt-2 text-[15px]"><span>Engineer&apos;s estimate<em className="block text-[13px] not-italic text-white/60">{c.total <= ee ? "Under" : "Over"} by {money(Math.abs(c.total - ee), 0)} ({((Math.abs(c.total - ee) / ee) * 100).toFixed(1)}%)</em></span><span>{money(ee, 0)}</span></div>}
          <div className="mt-4 grid grid-cols-2 gap-3">
            {([["cont", "Contingency %"], ["oh", "Overhead %"], ["profit", "Profit %"], ["bond", "Bond & ins. %"]] as const).map(([k, l]) => (
              <label key={k} className="label text-white/70">{l}<input className="input border-white/20 bg-ink-2 text-white" inputMode="decimal" value={b.markups[k]} onChange={(e) => set("markups", { ...b.markups, [k]: e.target.value })} /></label>
            ))}
          </div>
          <p className="mt-3 text-[13px] text-white/70">Typical public works ranges: contingency 3–10%, overhead 8–15%, profit 5–12%, bond about 1–2.5% of contract.</p>
        </aside>
      </div>
      {toast && (
        <div className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-lg bg-ink px-4 py-2 text-white shadow-xl">
          {toast}
          {undo && toast === "Line deleted." && <button className="rounded border border-white/40 px-2 py-1 text-sm" onClick={() => { setB((x) => { const items = [...x.items]; items.splice(undo.k, 0, undo.item); return { ...x, items }; }); setUndo(null); setToast(""); }}>Undo</button>}
        </div>
      )}
    </div>
  );
}
