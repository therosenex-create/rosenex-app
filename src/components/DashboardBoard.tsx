"use client";

import { Children, isValidElement, useState } from "react";
import ScrollTabs from "@/components/ScrollTabs";

const SECTIONS = [
  ["position", "Position"],
  ["performance", "Performance"],
  ["projects", "Projects"],
  ["pipeline", "Pipeline"],
  ["field", "Field"],
  ["records", "Records"],
  ["follow-up", "Follow-up"],
] as const;

export default function DashboardBoard({ children }: { children: React.ReactNode }) {
  const [active, setActive] = useState("position");
  return (
    <div className="space-y-6">
      <ScrollTabs label="Dashboard sections" hint="Swipe sideways for Field, Records, and Follow-up.">
        {SECTIONS.map(([id, label]) => (
          <button key={id} type="button" className={`tab ${active === id ? "tab-on" : ""}`} onClick={() => setActive(id)}>
            {label}
          </button>
        ))}
      </ScrollTabs>
      {Children.map(children, (child) => {
        if (!isValidElement<{ id?: string }>(child)) return child;
        return <div hidden={child.props.id !== active}>{child}</div>;
      })}
    </div>
  );
}
