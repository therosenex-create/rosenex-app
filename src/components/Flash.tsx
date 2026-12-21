/** Shows ?ok= / ?error= messages set by server actions after a redirect. */
export default function Flash({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const ok = typeof sp.ok === "string" ? sp.ok.slice(0, 200) : null;
  const err = typeof sp.error === "string" ? sp.error.slice(0, 300) : null;
  if (!ok && !err) return null;
  return (
    <p role={err ? "alert" : "status"} className={`mt-4 rounded-md border px-4 py-3 font-medium ${err ? "border-bronze/40 bg-[#F4EDE3] text-bronze-deep" : "border-ok/30 bg-[#E7EFEA] text-ok"}`}>
      {err ?? ok}
    </p>
  );
}
