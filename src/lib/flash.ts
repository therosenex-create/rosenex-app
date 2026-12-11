import { redirect } from "next/navigation";

/** Turn a Postgres/PostgREST error into a sentence a person can act on. */
export function friendly(message: string | undefined) {
  const m = (message ?? "Something went wrong").replace(/^ERROR:\s*/i, "");
  if (/row-level security|permission denied/i.test(m)) return "You don't have permission to do that.";
  return m.length > 300 ? m.slice(0, 300) : m;
}
/** Redirect back to `path` with a message in the query string. */
export function back(path: string, kind: "ok" | "error", message: string): never {
  const u = new URL(path, "http://x");
  u.searchParams.delete("ok"); u.searchParams.delete("error");
  u.searchParams.set(kind, kind === "error" ? friendly(message) : message);
  redirect(u.pathname + u.search);
}
