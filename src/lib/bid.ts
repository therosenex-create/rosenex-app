export type Item = { id: string; desc: string; unit: string; qty: number | string; cost: number | string; allow: boolean };
export type Markups = { cont: number | string; oh: number | string; profit: number | string; bond: number | string };
export type Addendum = { id: string; no: string | number; date: string; summary: string; ack: boolean };
export type Bid = {
  id: string; name: string; agency: string | null; bid_no: string | null; location: string | null;
  due_date: string | null; due_time: string | null; status: string; estimator: string | null;
  eng_estimate: number | null; notes: string | null; markups: Markups; items: Item[]; addenda: Addendum[];
  checklist: Record<string, boolean>; request_id: string | null; updated_at: string;
  takeoff_notes?: string | null; quote_log?: { id: string; vendor: string; item: string; amount: string; notes: string }[];
};

export const UNITS = ["LS", "EA", "LF", "SF", "SY", "CY", "TON", "HR", "DAY"];
export const BID_STATUSES = ["Pursuing", "Submitted", "Awarded", "In progress", "Complete", "Lost", "No-bid"];
export const OPEN = ["Pursuing", "Submitted"];
export const WON = ["Awarded", "In progress", "Complete"];

// Direct-cost starting points (labor at CA prevailing wage + material + equipment), 2025-26 Southern California.
// These are estimates: replace them with Rosenex's own costs.
export const LIB: [string, string, number][] = [
  ["Mobilization / demobilization", "LS", 5000], ["Traffic control (incl. plan, signs, flaggers)", "LS", 4500], ["SWPPP / BMPs", "LS", 2500],
  ["Crack seal, hot-applied rubberized", "LF", 1.35], ["Slurry seal, Type II", "SF", 0.3], ["Microsurfacing, Type III", "SF", 0.45], ["Sealcoat, 2 coats", "SF", 0.21],
  ['Remove & replace AC, 4" (dig-out)', "SF", 9], ['Cold plane 2" & AC overlay', "SF", 2.6], ["Hot mix asphalt (Type A)", "TON", 150],
  ['Thermoplastic striping, 4"', "LF", 1.05], ['Paint striping, 4", 2 coats', "LF", 0.4], ["Pavement legend / marking, thermo", "SF", 6.5], ["Parking stall restripe", "EA", 14],
  ["Wheel stop, remove & replace", "EA", 65], ["ADA curb ramp (Caltrans Std A88A)", "EA", 6000], ['Concrete sidewalk, 4"', "SF", 12.5], ["Curb & gutter, Type A2-6", "LF", 50],
  ["D-25 curb outlet modification", "EA", 3200], ["Catch basin replacement", "EA", 7500], ["Chain link fence, 6'", "LF", 42],
  ["Roadway excavation", "CY", 38], ["Hydroseed erosion control", "SF", 0.25], ['Engineered wood fiber surfacing, 12"', "SF", 3.25],
];

export const CHECKLIST: [string, string][] = [
  ["form", "Bid form complete, every line item priced"], ["bond", "Bid bond (10%) or cashier's check"],
  ["subs", "Subcontractor list (PCC §4104, over ½ of 1%)"], ["dir", "DIR registration, Rosenex and all subs (LC §1725.5)"],
  ["noncol", "Non-collusion declaration (PCC §7106)"], ["addenda", "All addenda acknowledged on bid form"],
  ["lic", "License class matches spec (A / C-8 / C-12 / C-32)"], ["ins", "Insurance and bonding requirements reviewed"],
  ["pw", "Prevailing wage determination checked"], ["rfi", "RFI / questions deadline met"],
];

export const TEMPLATES: Record<string, { label: string; items: [number, number][]; allow: [string, number][] }> = {
  blank: { label: "Blank estimate", items: [], allow: [] },
  lot: { label: "School parking lot rehab", items: [[0, 1], [1, 1], [3, 4500], [7, 1200], [4, 85000], [13, 160], [10, 2400], [12, 300], [14, 40]], allow: [["Allowance: unforeseen base repair (owner-directed)", 15000]] },
  road: { label: "Street crack seal & slurry", items: [[0, 1], [1, 1], [2, 1], [3, 12000], [4, 240000], [10, 6800], [12, 450]], allow: [["Allowance: utility cover adjustments", 5000]] },
  concrete: { label: "School sidewalk, curb & D-25", items: [[0, 1], [1, 1], [2, 1], [16, 2400], [17, 320], [18, 2], [15, 2]], allow: [["Allowance: unforeseen conditions", 5000]] },
};

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export function itemsFromTemplate(key: string): Item[] {
  const t = TEMPLATES[key] ?? TEMPLATES.blank;
  return [
    ...t.items.map(([k, q]) => ({ id: uid(), desc: LIB[k][0], unit: LIB[k][1], qty: q, cost: LIB[k][2], allow: false })),
    ...t.allow.map(([d, v]) => ({ id: uid(), desc: d, unit: "LS", qty: 1, cost: v, allow: true })),
  ];
}

export const num = (v: unknown) => {
  const n = parseFloat(String(v ?? "").replace(/[$,]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

/** True when at least one line has both a quantity and a cost. An empty bid is not a $0.00 total. */
export function bidAmountsEntered(b: Pick<Bid, "items">) {
  return (b.items ?? []).some((i) => num(i.qty) !== 0 && num(i.cost) !== 0);
}
const r2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

/** Step-by-step bid build-up. Markups compound in order; allowances carry at face value. */
export function calc(b: Pick<Bid, "items" | "markups">) {
  const m = b.markups ?? { cont: 0, oh: 0, profit: 0, bond: 0 };
  const items = b.items ?? [];
  const D = items.filter((i) => !i.allow).reduce((a, i) => a + num(i.qty) * num(i.cost), 0);
  const C = (D * num(m.cont)) / 100;
  const OH = ((D + C) * num(m.oh)) / 100;
  const P = ((D + C + OH) * num(m.profit)) / 100;
  const B = ((D + C + OH + P) * num(m.bond)) / 100;
  const base = D + C + OH + P + B;
  const f = D > 0 ? base / D : 1;
  const rows = items.map((i) => {
    const u = i.allow ? r2(num(i.cost)) : r2(num(i.cost) * f);
    return { u, ext: r2(num(i.qty) * u) };
  });
  const A = items.reduce((a, i, k) => a + (i.allow ? rows[k].ext : 0), 0);
  const total = rows.reduce((a, r) => a + r.ext, 0);
  return { D, C, OH, P, B, base, f, rows, A, total, round: total - A - base };
}
