import { EVERYONE, requireRole } from "@/lib/auth";
import RequestForm from "./RequestForm";

export default async function NewRequest() {
  const { profile } = await requireRole(EVERYONE, { skipMfa: true });
  return (
    <div className="max-w-3xl">
      <h1 className="h-page">New bid request</h1>
      <p className="mb-6 mt-2 text-mut">Send the project details and documents. You&apos;ll see Rosenex&apos;s status updates and quote here.</p>
      <RequestForm userId={profile.id} />
    </div>
  );
}
