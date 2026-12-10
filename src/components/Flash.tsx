/** Shows ?ok= / ?error= messages set by server actions after a redirect. */
export default function Flash({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const ok = typeof sp.ok === "string" ? sp.ok.slice(0, 200) : null;
  const err = typeof sp.error === "string" ? sp.error.slice(0, 300) : null;
  if (!ok && !err) return null;
  return (
    <p role={err ? "alert" : "status"} className={`mt-4 rounded-lg border px-4 py-3 font-semibold ${err ? "border-acc/40 bg-acc/5 text-acc" : "border-ok/40 bg-ok/5 text-ok"}`}>
      {err ?? ok}
    </p>
  );
}
