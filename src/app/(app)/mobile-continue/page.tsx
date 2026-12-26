import { STAFF, requireRole } from "@/lib/auth";
import MobileContinue from "./MobileContinue";

export default async function MobileContinuePage() {
  await requireRole(STAFF, { skipMfa: true });
  return <MobileContinue />;
}
