import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";

const W2 = new Set(["Pay stub", "W-2", "W-2c", "W-4"]);
const CONTRACTOR = new Set(["1099-NEC", "W-9"]);

export default async function Documents() {
  const { supabase, profile } = await getSession();
  if (!supabase || !profile) redirect("/login");
  if (!profile.active || profile.access_state === "disabled") redirect("/inactive");
  const worker = profile.worker_class ?? "w2";
  const { data, error } = await supabase.from("payroll_documents")
    .select("id, doc_type, pay_date, pay_period_start, pay_period_end, tax_year, storage_path, status")
    .eq("status", "Published").order("pay_date", { ascending: false });
  const allowed = worker === "contractor" ? CONTRACTOR : W2;
  const docs = (data ?? []).filter((d) => allowed.has(d.doc_type));
  const paths = docs.map((d) => d.storage_path).filter(Boolean);
  const signed = paths.length ? (await supabase.storage.from("payroll-docs").createSignedUrls(paths, 60)).data ?? [] : [];
  const url = (path: string) => signed.find((x) => x.path === path)?.signedUrl;
  return (
    <div className="max-w-3xl">
      <h1 className="h-page">Pay and tax documents</h1>
      <p className="mt-1 text-mut">
        {profile.access_state === "former" ? "Your employment has ended. This page is the only part of the app still open to you. " : ""}
        {worker === "contractor"
          ? "You are on file as a contractor, so this list is your 1099-NEC and W-9."
          : "You are on file as a W-2 employee, so this list is your pay statements, W-2, and the W-4 on file."}
        {" "}QuickBooks Online Payroll is the record. Nothing here is a calculated amount.
      </p>
      {error && <p className="mt-4 font-semibold text-acc">{error.message}</p>}
      <ul className="mt-6 divide-y divide-line">
        {docs.map((d) => {
          const u = url(d.storage_path);
          const when = d.doc_type === "Pay stub" ? `${d.pay_period_start ?? ""} to ${d.pay_period_end ?? ""}${d.pay_date ? ` · paid ${d.pay_date}` : ""}` : (d.tax_year ? String(d.tax_year) : "On file");
          return (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span><b>{d.doc_type}</b><span className="block text-[13px] text-mut">{when}</span></span>
              {u ? <a className="btn" href={u} target="_blank" rel="noreferrer">Open</a> : <span className="text-mut">File not available</span>}
            </li>
          );
        })}
        {!docs.length && !error && <li className="py-3 text-mut">Nothing has been published for you yet.</li>}
      </ul>
    </div>
  );
}
