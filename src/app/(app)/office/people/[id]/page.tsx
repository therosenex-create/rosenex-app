import Link from "next/link";
import { notFound } from "next/navigation";
import { ADMIN, requireRole, ROLE_LABEL, type Profile, type Role } from "@/lib/auth";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { disableEmployee, releaseEmployee, saveStaffProfile, setWorkerClass } from "../../actions";
import type { EmployeeDoc } from "@/lib/employeeDocs";
import PersonnelFileForm from "../PersonnelFileForm";

const ROLES: Role[] = ["employee", "project_manager", "finance", "executive", "admin", "customer"];

export default async function Person({ params }: PageProps<"/office/people/[id]">) {
  const { id } = await params;
  const { supabase, profile: me } = await requireRole(ADMIN);
  const { data } = await supabase.from("profiles").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const p = data as Profile;
  const self = p.id === me.id;
  const { data: docs } = await supabase.from("employee_documents")
    .select("id, owner_id, category, name, issuer, document_number, issued_on, expires_on, storage_path, file_name, status, replaces_id, review_note, created_at")
    .eq("owner_id", p.id).order("created_at", { ascending: false });
  const files = (docs ?? []) as EmployeeDoc[];
  const paths = files.map((d) => d.storage_path);
  const signed = paths.length ? (await supabase.storage.from("employee-docs").createSignedUrls(paths, 60)).data ?? [] : [];
  const fileUrl = (path: string) => signed.find((x) => x.path === path)?.signedUrl;
  return (
    <div className="max-w-3xl">
      <Link href="/office/people" className="text-sm font-semibold text-bronze-deep">← People</Link>
      <h1 className="h-page mt-2">{p.full_name || p.email}</h1>
      <p className="text-mut">{p.email} · account created {fmtDateTime(p.created_at)}</p>
      <form action={saveStaffProfile} className="card mt-6 grid gap-4 sm:grid-cols-2">
        <input type="hidden" name="id" value={p.id} />
        <label className="label">Full name<input name="full_name" defaultValue={p.full_name ?? ""} className="input" /></label>
        <label className="label">Access role
          <select name="role" defaultValue={p.role} className="input" disabled={self}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
          {self && <input type="hidden" name="role" value={p.role} />}
        </label>
        <label className="label">Job title<input name="title" defaultValue={p.title ?? ""} className="input" placeholder="Foreman" /></label>
        <label className="label">Trade / classification<input name="trade" defaultValue={p.trade ?? ""} className="input" placeholder="Laborer Group 1, Operating Engineer" /></label>
        <label className="label">Phone<input name="phone" defaultValue={p.phone ?? ""} className="input" /></label>
        <label className="label">Hire date<input type="date" name="hire_date" defaultValue={p.hire_date ?? ""} className="input" /></label>
        <label className="label">Emergency contact<input name="emergency_contact" defaultValue={p.emergency_contact ?? ""} className="input" /></label>
        <label className="label">Emergency phone<input name="emergency_phone" defaultValue={p.emergency_phone ?? ""} className="input" /></label>
        <label className="label sm:col-span-2">Notes (staff only)<textarea name="staff_notes" rows={3} defaultValue={p.staff_notes ?? ""} className="input" /></label>
        <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" name="active" defaultChecked={p.active} disabled={self} className="h-5 w-5" /> Active (unchecked blocks sign-in to the app)</label>
        {self && <input type="hidden" name="active" value="on" />}
        <div className="sm:col-span-2"><button className="btn-ink">Save</button></div>
      </form>
      <form action={setWorkerClass} className="card mt-6 grid gap-3 sm:grid-cols-[1fr_auto]">
        <input type="hidden" name="id" value={p.id} />
        <label className="label">Tax status
          <select name="worker_class" defaultValue={p.worker_class ?? "w2"} className="input">
            <option value="w2">W-2 employee (pay statements, W-2, W-4)</option>
            <option value="contractor">1099 contractor (W-9 and 1099-NEC)</option>
          </select>
        </label>
        <button className="btn">Save tax status</button>
      </form>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <form action={releaseEmployee} className="card grid gap-3">
          <h2 className="h-sec">End employment, keep documents</h2>
          <p className="text-[15px] text-mut">They can still sign in, and only to their own pay, tax, and personal documents. Needs a two-factor administrator sign-in.</p>
          <input type="hidden" name="id" value={p.id} />
          <label className="label">Last day<input type="date" name="last_day" required className="input" /></label>
          <button className="btn">Release as former employee</button>
        </form>
        <form action={disableEmployee} className="card grid gap-3">
          <h2 className="h-sec">Lock the account completely</h2>
          <p className="text-[15px] text-mut">No sign-in at all, including documents. Use this when they should not have access.</p>
          <input type="hidden" name="id" value={p.id} />
          <button className="btn">Disable sign-in</button>
        </form>
      </div>
      <section className="mt-8">
        <h2 className="h-sec">Employee documents</h2>
        <p className="mt-1 text-[15px] text-mut">Certifications, identification, forms, contracts, onboarding packets, and personnel records. A former employee can still open their own entitled files.</p>
        <ul className="mt-3 divide-y divide-line">
          {files.map((d) => {
            const href = fileUrl(d.storage_path);
            return (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <span><b>{d.name}</b> <span className="text-[13px] text-mut">{d.category} · {d.status}{d.expires_on ? ` · expires ${fmtDate(d.expires_on)}` : ""}</span></span>
                {href ? <a className="btn" href={href} target="_blank" rel="noreferrer">Open</a> : <span className="text-mut">File not uploaded</span>}
              </li>
            );
          })}
          {!files.length && <li className="py-2 text-mut">No documents on file yet.</li>}
        </ul>
      </section>
      {p.role !== "customer" && <PersonnelFileForm ownerId={p.id} />}
    </div>
  );
}
