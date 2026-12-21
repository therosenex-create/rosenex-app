"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { COMPANY } from "@/lib/company";

export default function PublicHeader() {
  const pathname = usePathname();
  const signingIn = pathname.startsWith("/login");
  return (
    <header className="border-b border-line bg-white">
      <div className="wrap flex items-center justify-between gap-3 py-4">
        <Link href="/" className="flex min-h-11 items-baseline gap-3">
          <span className="font-display text-[22px] font-medium tracking-[0.18em]">ROSENEX</span>
          <span className="hidden text-sm text-mut sm:inline">Business platform</span>
        </Link>
        <div className="flex items-center gap-2 text-sm">
          <a href={COMPANY.site} className="hidden min-h-11 items-center px-2 text-mut underline-offset-4 hover:text-ink hover:underline sm:inline-flex">rosenex.co</a>
          {!signingIn && <Link href="/login" className="btn">Sign in</Link>}
        </div>
      </div>
    </header>
  );
}
