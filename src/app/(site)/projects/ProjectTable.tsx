"use client";
import { useState } from "react";
import type { Project } from "@/lib/site";

export default function ProjectTable({ projects }: { projects: Project[] }) {
  const [client, setClient] = useState("All");
  const [q, setQ] = useState("");
  const clients = ["All", ...Array.from(new Set(projects.map((p) => p.client)))];
  const rows = projects.filter(
    (p) => (client === "All" || p.client === client) && (!q || `${p.name} ${p.scope}`.toLowerCase().includes(q.toLowerCase())),
  );
  return (
    <>
      <div className="mt-6 flex flex-wrap gap-3">
        <label className="label w-full max-w-xs">Search<input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="School, scope…" /></label>
        <label className="label w-full max-w-xs">Client
          <select className="input" value={client} onChange={(e) => setClient(e.target.value)}>{clients.map((c) => <option key={c}>{c}</option>)}</select>
        </label>
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="tbl min-w-[720px]">
          <thead><tr><th>Project</th><th>Client</th><th>Category</th><th>Scope</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.name}><td className="font-semibold">{p.name}</td><td>{p.client}</td><td>{p.category}</td><td className="text-mut">{p.scope}</td><td className="whitespace-nowrap">{p.status}</td></tr>
            ))}
            {!rows.length && <tr><td colSpan={5} className="py-8 text-center text-mut">No projects match.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
