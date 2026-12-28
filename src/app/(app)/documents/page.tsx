import { redirect } from "next/navigation";
import { getSession, STAFF } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import Flash from "@/components/Flash";
import { daysLeft, expiryLabel } from "@/lib/compliance";
import type { EmployeeDoc } from "@/lib/employeeDocs";
import EmployeeUpload from "./EmployeeUpload";
import { withdrawMyDocument } from "./actions";

const W2 = new Set(["Pay stub", "W-2", "W-2c", "W-4"]);
const CONTRACTOR = new Set(["1099-NEC", "W-9"]);

export default async function Documents({ searchParams }: PageProps<"/documents">) {
  const sp = await searchParams;
  const { supabase, profile } = await getSession();
  if (!supabase || !profile) redirect("/login");
  if (!profile.active || profile.access_state === "disabled") redirect("/inactive");
  if (profile.role === "customer") redirect("/portal");
  const worker = profile.worker_class ?? "w2";
  const former = profile.access_state === "former";
  const canUpload = !former && STAFF.includes(profile.role);
  const [{ data, error }, personal] = await Promise.all([
    supabase.from("payroll_documents")
      .select("id, doc_type, pay_date, pay_period_start, pay_period_end, tax_year, storage_path, status")
      .eq("status", "Published").order("pay_date", { ascending: false }),
    supabase.from("employee_documents")
      .select("id, owner_id, category, name, issuer, document_number, issued_on, expires_on, storage_path, file_name, status, replaces_id, review_note, created_at")
      .eq("owner_id", profile.id)
      .order("created_at", { ascending: false }),
  ]);
  const allowed = worker === "contractor" ? CONTRACTOR : W2;
  const docs = (data ?? []).filter((d) => allowed.has(d.doc_type));
  const mine = (personal.data ?? []) as EmployeeDoc[];
  const payPaths = docs.map((d) => d.storage_path).filter(Boolean);
  const myPaths = mine.map((d) => d.storage_path).filter(Boolean);
  const [paySigned, mySigned] = await Promise.all([
    payPaths.length ? supabase.storage.from("payroll-docs").createSignedUrls(payPaths, 60) : Promise.resolve({ data: [] }),
    myPaths.length ? supabase.storage.from("employee-docs").createSignedUrls(myPaths, 60) : Promise.resolve({ data: [] }),
  ]);
  const payUrl = (path: string) => paySigned.data?.find((x) => x.path === path)?.signedUrl;
  const myUrl = (path: string) => mySigned.data?.find((x) => x.path === path)?.signedUrl;
  const renewals = mine.filter((d) => d.status === "Needs replacement" || d.status === "Accepted").map((d) => ({ id: d.id, name: d.name, status: d.status }));

  return (
    <div className="max-w-3xl">
      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">Crew</p>
      <h1 className="h-page mt-1">My documents</h1>
      <p className="mt-2 text-mut">
        {former ? "Your employment has ended. You can still open the documents you are entitled to. " : ""}
        {worker === "contractor"
          ? "You are on file as a contractor, so pay and tax files here are your 1099-NEC and W-9."
          : "You are on file as a W-2 employee, so pay and tax files here are your pay statements, W-2, and the W-4 on file."}
        {" "}QuickBooks Online Payroll is the record. Nothing here is a calculated amount.
      </p>
      <Flash sp={sp} />
      {error && <p className="mt-4 font-semibold text-bronze">{error.message}</p>}
      {personal.error && <p className="mt-4 font-semibold text-bronze">{personal.error.message}</p>}

      <h2 className="h-sec mt-8">Pay and tax documents</h2>
      <ul className="mt-3 divide-y divide-line">
        {docs.map((d) => {
          const u = payUrl(d.storage_path);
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

      <h2 className="h-sec mt-8">Certifications, identification, forms, contracts, and personnel records</h2>
      <ul className="mt-3 divide-y divide-line">
        {mine.map((d) => {
          const u = myUrl(d.storage_path);
          const left = daysLeft(d.expires_on);
          const exp = expiryLabel(left);
          return (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span>
                <b>{d.name}</b>
                <span className="block text-[13px] text-mut">{d.category} · {d.status}{d.expires_on ? ` · ${exp.text} · ${fmtDate(d.expires_on)}` : ""}{d.review_note ? ` · ${d.review_note}` : ""}</span>
              </span>
              <span className="flex flex-wrap gap-2">
                {u ? <a className="btn" href={u} target="_blank" rel="noreferrer">Open</a> : <span className="text-mut">File not uploaded</span>}
                {d.status === "Submitted" && (
                  <form action={withdrawMyDocument}><input type="hidden" name="id" value={d.id} /><button className="btn">Withdraw</button></form>
                )}
              </span>
            </li>
          );
        })}
        {!mine.length && !personal.error && <li className="py-3 text-mut">You have not uploaded a certification, ID, form, contract, or personnel record yet.</li>}
      </ul>
      {canUpload && <EmployeeUpload userId={profile.id} renewals={renewals} />}
    </div>
  );
}
