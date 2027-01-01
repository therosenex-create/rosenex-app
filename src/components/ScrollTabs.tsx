"use client";

import { useEffect, useRef, useState } from "react";

export default function ScrollTabs({ children, hint, label }: { children: React.ReactNode; hint: string; label: string }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [canScroll, setCanScroll] = useState(false);
  const [atEnd, setAtEnd] = useState(true);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const update = () => {
      const overflow = el.scrollWidth - el.clientWidth > 8;
      setCanScroll(overflow);
      setAtEnd(!overflow || el.scrollLeft + el.clientWidth >= el.scrollWidth - 8);
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, []);

  return (
    <div className="relative mt-5">
      <div ref={scroller} className="tab-scroll border-b border-line" role="navigation" aria-label={label}>
        {children}
      </div>
      {canScroll && !atEnd && (
        <div className="pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-[#faf9f6] to-transparent" aria-hidden />
      )}
      {canScroll && !atEnd && (
        <p className="mt-2 text-[12px] text-mut">{hint}</p>
      )}
    </div>
  );
}
