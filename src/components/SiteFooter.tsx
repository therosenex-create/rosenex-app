import Link from "next/link";
import { COMPANY } from "@/lib/site";

export default function SiteFooter() {
  return (
    <footer className="mt-auto bg-navy text-slate-300">
      <div className="wrap grid gap-8 py-10 text-[15px] sm:grid-cols-3">
        <div>
          <div className="font-display text-2xl font-bold tracking-[0.06em] text-white">ROSENEX</div>
          <p className="mt-1">Engineering &amp; Construction · San Diego, CA</p>
          <p className="mt-3 text-[13px]">Class A · CSLB #1135412 · DIR #2000011009 · SB/SBPW #2050880</p>
        </div>
        <div>
          <div className="font-semibold text-white">Contact</div>
          <p className="mt-1">{COMPANY.address}</p>
          <p>Main <a className="underline" href={`tel:+1${COMPANY.phoneMain.replace(/-/g, "")}`}>{COMPANY.phoneMain}</a></p>
          <p>Mobile <a className="underline" href={`tel:+1${COMPANY.phoneMobile.replace(/-/g, "")}`}>{COMPANY.phoneMobile}</a></p>
          <p><a className="underline" href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a></p>
        </div>
        <div>
          <div className="font-semibold text-white">Follow</div>
          <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            {COMPANY.social.map((s) => (
              <li key={s.href}><a className="hover:text-white" href={s.href} target="_blank" rel="noreferrer">{s.label}</a></li>
            ))}
          </ul>
          <div className="mt-4 flex gap-4 text-[13px]">
            <Link href="/login" className="hover:text-white">Customer &amp; crew sign in</Link>
          </div>
        </div>
      </div>
      <div className="border-t border-white/10 py-4 text-center text-[13px]">© {new Date().getFullYear()} Rosenex. All rights reserved.</div>
    </footer>
  );
}
