import Link from "next/link";
import { COMPANY } from "@/lib/company";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="bg-navy text-white">
        <div className="wrap flex items-center justify-between gap-3 py-4">
          <Link href="/" className="flex items-baseline gap-3">
            <span className="font-display text-[26px] font-bold tracking-[0.06em]">ROSENEX</span>
            <span className="text-sm text-slate-300">Business app</span>
          </Link>
          <a href={COMPANY.site} className="text-sm text-slate-200 underline-offset-4 hover:underline">rosenex.co</a>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-line py-6 text-center text-[13px] text-mut">
        {COMPANY.name} · {COMPANY.license} · <a className="underline" href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a> · {COMPANY.phoneMain}
      </footer>
    </>
  );
}
