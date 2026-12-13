"use client";
export default function PrintButton({ label = "Print / save PDF" }: { label?: string }) {
  return <button type="button" onClick={() => window.print()} className="btn print:hidden">{label}</button>;
}
