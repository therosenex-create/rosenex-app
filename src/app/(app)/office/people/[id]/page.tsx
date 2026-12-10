import Link from "next/link";
import { notFound } from "next/navigation";
import { ADMIN, requireRole, ROLE_LABEL, type Profile, type Role } from "@/lib/auth";
import { fmtDateTime } from "@/lib/format";
import { saveStaffProfile } from "../../actions";

const ROLES: Role[] = ["employee", "project_manager", "finance", "executive", "admin", "customer"];

export default async function Person({ params }: PageProps<"/office/people/[id]">) {
  const { id } = await params;
  const { supabase, profile: me } = await requireRole(ADMIN);
  const { data } = await supabase.from("profiles").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const p = data as Profile;
  const self = p.id === me.id;
  return (
    <div className="max-w-3xl">
      <Link href="/office/people" className="text-sm font-semibold text-steel">← People</Link>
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
        <div className="sm:col-span-2"><button className="btn-navy">Save</button></div>
      </form>
    </div>
  );
}
