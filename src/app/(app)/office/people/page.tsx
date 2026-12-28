import Link from "next/link";
import { isAdmin, requireRole, ROLE_LABEL, STAFF, type Profile, type Role } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { inviteStaff, revokeInvite } from "../actions";
import { loadDirectory, type DirectoryPerson } from "@/lib/directory";
import { sessionAal2 } from "@/lib/auth";
import RingStat from "@/components/RingStat";

const STAFF_ROLES: Role[] = ["employee", "project_manager", "finance", "executive", "admin"];

export default async function People({ searchParams }: PageProps<"/office/people">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.toLowerCase() : "";
  const tab = sp.tab === "customers" ? "customers" : "staff";
  const { supabase, profile: me } = await requireRole(STAFF);
  const admin = isAdmin(me.role);
  const books = me.role === "admin";
  const aal2 = books ? await sessionAal2(supabase) : false;
  const [{ data }, { data: invites }, directory] = await Promise.all([
    books && aal2 ? supabase.from("profiles").select("*").order("full_name") : Promise.resolve({ data: [] }),
    admin ? supabase.from("staff_invites").select("*").is("accepted_at", null).order("created_at", { ascending: false }) : Promise.resolve({ data: [] }),
    loadDirectory(supabase),
  ]);
  const all = ((books && aal2 ? data : directory) ?? []) as (Profile | DirectoryPerson)[];
  const list = all.filter((p) => (tab === "customers" ? p.role === "customer" : p.role !== "customer"))
    .filter((p) => !q || [p.full_name, p.email, p.company, p.title, p.trade].join(" ").toLowerCase().includes(q));
  const canSeeCustomers = me.role !== "employee";
  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-bronze-deep">People</p>
      <h1 className="h-page mt-1">{admin ? "People" : "Directory"}</h1>
      <p className="mt-2 text-mut">{all.filter((p) => p.role !== "customer" && p.active).length} active staff{canSeeCustomers ? ` · ${all.filter((p) => p.role === "customer").length} customer accounts` : ""}</p>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <RingStat label="Active staff" value={String(all.filter((p) => p.role !== "customer" && p.active).length)} hint={`${all.filter((p) => p.role !== "customer").length} staff records`} pct={all.filter((p) => p.role !== "customer").length ? all.filter((p) => p.role !== "customer" && p.active).length / all.filter((p) => p.role !== "customer").length : null} />
        <RingStat label="Shown in this view" value={String(list.length)} hint="After the current search" pct={null} />
      </div>
      {!books && <p className="mt-1 text-[13px] text-mut">This directory shows names and work contact details only. Pay, hire dates, and personnel notes stay with the CEO.</p>}

      {admin && (
        <section className="card mt-6">
          <h2 className="h-sec">Invite a team member</h2>
          <p className="mt-1 text-[15px] text-mut">They create their account at app.rosenex.co with this email and get the role automatically. If they already have an account, it is upgraded right away.</p>
          <form action={inviteStaff} className="mt-4 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1fr_180px_auto]">
            <label className="label">Email *<input name="email" type="email" required className="input" placeholder="name@rosenex.co" /></label>
            <label className="label">Full name<input name="full_name" className="input" /></label>
            <label className="label">Job title<input name="title" className="input" placeholder="Foreman, Estimator" /></label>
            <label className="label">Role *<select name="role" className="input" defaultValue="employee">{STAFF_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></label>
            <button className="btn-bronze">Send invite</button>
          </form>
          {!!invites?.length && (
            <div className="mt-5">
              <h3 className="font-semibold text-ink">Waiting to sign up</h3>
              <ul className="mt-2 divide-y divide-line">{invites.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                  <span><b>{i.full_name || i.email}</b> <span className="text-mut">· {i.email} · {ROLE_LABEL[i.role as Role]}{i.title ? ` · ${i.title}` : ""} · invited {fmtDate(i.created_at)}</span></span>
                  <form action={revokeInvite}><input type="hidden" name="id" value={i.id} /><button className="text-sm text-mut underline hover:text-bronze">Revoke</button></form>
                </li>))}</ul>
              <p className="mt-2 text-[13px] text-mut">Send them this link to sign up: https://app.rosenex.co/login?mode=signup</p>
            </div>
          )}
        </section>
      )}

      <div className="mt-6 flex flex-wrap items-end gap-3">
        {canSeeCustomers && <div className="flex gap-1 border-b border-line">
          <Link href="/office/people" className={`tab ${tab === "staff" ? "tab-on" : ""}`}>Staff</Link>
          <Link href="/office/people?tab=customers" className={`tab ${tab === "customers" ? "tab-on" : ""}`}>Customers</Link>
        </div>}
        <form className="flex items-end gap-2"><input type="hidden" name="tab" value={tab} /><label className="label w-64">Search<input name="q" defaultValue={q} className="input" placeholder="Name, email, title, company" /></label><button className="btn">Search</button></form>
      </div>
      <div className="mt-4 hidden min-w-0 xl:block">
        <table className="tbl w-full table-fixed">
          <colgroup>
            <col className="w-[16%]" />
            <col className="w-[14%]" />
            <col className="w-[28%]" />
            <col className="w-[12%]" />
            <col className="w-[16%]" />
            <col className="w-[8.75rem]" />
          </colgroup>
          <thead><tr><th>Name</th><th>{tab === "customers" ? "Company" : "Title / trade"}</th><th>Email</th><th>Phone</th><th>Access</th><th className="whitespace-nowrap">Since</th></tr></thead>
          <tbody>{list.map((p) => (
            <tr key={p.id} className={p.active ? "" : "opacity-60"}>
              <td className="font-semibold">{admin ? <Link href={`/office/people/${p.id}`} className="text-bronze-deep underline">{p.full_name || p.email}</Link> : p.full_name || p.email}{p.id === me.id && <span className="ml-2 text-[13px] text-mut">(you)</span>}</td>
              <td>{tab === "customers" ? p.company || "—" : [p.title, p.trade].filter(Boolean).join(" · ") || "—"}</td>
              <td className="break-all"><a href={`mailto:${p.email}`} className="underline">{p.email}</a></td>
              <td>{p.phone ? <a href={`tel:${p.phone}`} className="underline">{p.phone}</a> : "—"}</td>
              <td><span className="pill">{p.access_state === "former" ? "Former employee" : p.active ? ROLE_LABEL[p.role as Role] : "Inactive"}</span></td>
              <td className="whitespace-nowrap">{admin && aal2 && "hire_date" in p ? fmtDate((p as Profile).hire_date ?? (p as Profile).created_at) : "—"}</td>
            </tr>
          ))}{!list.length && <tr><td colSpan={6} className="py-6 text-center text-mut">Nobody matches.</td></tr>}</tbody>
        </table>
      </div>
      <div className="mt-4 grid gap-3 xl:hidden">
        {list.map((p) => (
          <article key={p.id} className={`card ${p.active ? "" : "opacity-60"}`}>
            <div className="flex items-center gap-3">
              <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#F4EDE3] font-display text-[15px] font-medium text-bronze-deep">{(p.full_name || p.email || "?").slice(0, 1).toUpperCase()}</span>
              <div className="font-semibold">{admin ? <Link href={`/office/people/${p.id}`} className="text-bronze-deep underline">{p.full_name || p.email}</Link> : p.full_name || p.email}{p.id === me.id && <span className="ml-2 text-[13px] text-mut">(you)</span>}</div>
            </div>
            <p className="mt-1 text-[14px] text-mut">{tab === "customers" ? p.company || "—" : [p.title, p.trade].filter(Boolean).join(" · ") || "—"}</p>
            <p className="file-name mt-1 text-[14px]"><a href={`mailto:${p.email}`} className="underline">{p.email}</a></p>
            <p className="mt-2 text-[13px] text-mut">{p.access_state === "former" ? "Former employee" : p.active ? ROLE_LABEL[p.role as Role] : "Inactive"} · {admin && aal2 && "hire_date" in p ? fmtDate((p as Profile).hire_date ?? (p as Profile).created_at) : "—"}</p>
          </article>
        ))}
        {!list.length && <p className="text-mut">Nobody matches.</p>}
      </div>
    </div>
  );
}
