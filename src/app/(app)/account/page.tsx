import { EVERYONE, requireRole } from "@/lib/auth";
import AccountForms from "./AccountForms";

export default async function Account() {
  const { profile } = await requireRole(EVERYONE);
  return (<div><h1 className="h-page mb-6">Account</h1><AccountForms profile={profile} /></div>);
}
