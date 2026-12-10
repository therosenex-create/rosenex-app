import { requireRole } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { setRole } from "../actions";

export default async function Team({ searchParams }: PageProps<"/admin/team">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.toLowerCase() : "";
  const { supabase, profile: me } = await requireRole(["admin"]);
  const { data } = await supabase.from("profiles").select("*").order("created_at", { ascending: false });
  const rows = (data ?? []).filter((p) => !q || [p.full_name, p.email, p.company].join(" ").toLowerCase().includes(q));
  const count = (r: string) => (data ?? []).filter((p) => p.role === r).length;
  return (
    <div>
      <h1 className="h-page">Team &amp; customers</h1>
      <p className="mt-1 text-mut">Everyone signs up at /login as a customer. Switch Rosenex staff to Employee so they get the time clock. {count("admin")} admin · {count("employee")} employees · {count("customer")} customers</p>
      <form className="mt-4"><label className="label max-w-sm">Search<input name="q" defaultValue={q} className="input" placeholder="Name, email, company" /></label></form>
      <div className="mt-4 overflow-x-auto"><table className="tbl min-w-[760px]">
        <thead><tr><th>Name</th><th>Company</th><th>Email</th><th>Phone</th><th>Joined</th><th>Access</th></tr></thead>
        <tbody>{rows.map((p) => (
          <tr key={p.id}><td className="font-semibold">{p.full_name || "—"}</td><td>{p.company || "—"}</td><td><a href={`mailto:${p.email}`} className="underline">{p.email}</a></td><td>{p.phone || "—"}</td><td className="whitespace-nowrap">{fmtDate(p.created_at)}</td>
            <td>{p.id === me.id ? <span className="pill">admin (you)</span> : (
              <form action={setRole} className="flex gap-2"><input type="hidden" name="id" value={p.id} />
                <select name="role" defaultValue={p.role} className="input min-h-9 w-auto py-1">{["customer", "employee", "admin"].map((r) => <option key={r}>{r}</option>)}</select>
                <button className="btn min-h-9">Save</button></form>)}</td></tr>
        ))}</tbody>
      </table></div>
    </div>
  );
}
