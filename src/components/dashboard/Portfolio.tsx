"use client";

import { useState } from "react";
import { Donut, StatusBars } from "@/components/dashboard/Charts";
import type { NamedCount } from "@/lib/dashboard";

export default function Portfolio({ rows }: { rows: NamedCount[] }) {
  const [active, setActive] = useState<string>("");
  const shown = active ? rows.filter((r) => r.key === active) : rows;
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_220px]">
      <StatusBars rows={rows} active={active} onSelect={(key) => setActive((cur) => (cur === key ? "" : key))} />
      <Donut rows={shown} />
    </div>
  );
}
