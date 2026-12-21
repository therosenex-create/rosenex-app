import { COMPANY } from "@/lib/company";

export default function Inactive() {
  return (
    <div className="wrap max-w-xl py-16">
      <h1 className="h-page">Account inactive</h1>
      <p className="mt-3 text-lg text-mut">This account has been deactivated. If you think this is a mistake, contact the Rosenex office at {COMPANY.phoneMain} or <a className="underline underline-offset-4" href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>.</p>
      <form action="/auth/signout" method="post" className="mt-6"><button className="btn">Sign out</button></form>
    </div>
  );
}
