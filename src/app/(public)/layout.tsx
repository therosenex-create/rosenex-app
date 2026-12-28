import PublicHeader from "@/components/PublicHeader";
import { COMPANY } from "@/lib/company";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PublicHeader />
      <main className="flex-1">{children}</main>
      <footer className="border-t border-line py-6 text-center text-[13px] text-mut">
        {COMPANY.name} · {COMPANY.license} · {COMPANY.address} · <a className="underline underline-offset-4" href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a> · {COMPANY.phoneMain}
      </footer>
    </>
  );
}
