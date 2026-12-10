import type { Metadata } from "next";
import { PROJECTS } from "@/lib/site";
import ProjectTable from "./ProjectTable";

export const metadata: Metadata = { title: "Projects" };

export default function Projects() {
  const done = PROJECTS.filter((p) => p.status.startsWith("Completed")).length;
  return (
    <div className="wrap py-12">
      <h1 className="h-page">Civil &amp; public works projects</h1>
      <p className="mt-3 max-w-3xl text-lg text-mut">Public engineering, concrete, drainage and site improvement work across San Diego County, much of it on active school campuses.</p>
      <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-3">
        <div className="bg-white p-4"><div className="text-[13px] text-mut">Projects listed</div><div className="font-display text-3xl font-bold">{PROJECTS.length}</div></div>
        <div className="bg-white p-4"><div className="text-[13px] text-mut">Completed</div><div className="font-display text-3xl font-bold">{done}</div></div>
        <div className="bg-white p-4"><div className="text-[13px] text-mut">Agencies served</div><div className="font-display text-3xl font-bold">{new Set(PROJECTS.map((p) => p.client)).size}</div></div>
      </div>
      <ProjectTable projects={PROJECTS} />
    </div>
  );
}
