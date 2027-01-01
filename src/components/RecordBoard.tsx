export function RecordBoard({ children, empty }: { children: React.ReactNode; empty?: React.ReactNode }) {
  const items = Array.isArray(children) ? children.filter(Boolean) : children;
  const count = Array.isArray(items) ? items.length : items ? 1 : 0;
  if (!count) return <p className="mt-4 rounded-[20px] border border-dashed border-line bg-paper-2 px-5 py-8 text-center text-[14px] text-mut">{empty ?? "No records match."}</p>;
  return <div className="mt-4 grid gap-3">{items}</div>;
}

export function RecordCard({
  title, meta, aside, children,
}: {
  title: React.ReactNode;
  meta?: React.ReactNode;
  aside?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <article className="rounded-[20px] border border-line bg-[#fffdf9] px-5 py-4 shadow-[0_10px_28px_rgba(26,25,23,0.04)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-display text-[18px] font-medium tracking-tight text-ink">{title}</div>
          {meta ? <div className="mt-1 text-[13px] text-mut">{meta}</div> : null}
        </div>
        {aside ? <div className="text-right text-[14px] tabular-nums text-ink">{aside}</div> : null}
      </div>
      {children ? <div className="mt-3 text-[14px] text-ink">{children}</div> : null}
    </article>
  );
}
