"use client";
import { useRef, useState } from "react";

type Point = [number, number];

/** Draws a signature and returns the stroke JSON required by toolbox_signatures. */
export default function SignaturePad({ name = "signature" }: { name?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Point[][]>([]);
  const drawing = useRef(false);
  const [empty, setEmpty] = useState(true);
  const [payload, setPayload] = useState("{\"strokes\":[]}");

  function pos(e: React.PointerEvent<HTMLCanvasElement>): Point {
    const box = e.currentTarget.getBoundingClientRect();
    return [Math.round(e.clientX - box.left), Math.round(e.clientY - box.top)];
  }

  function paint() {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    ctx.clearRect(0, 0, el.width, el.height);
    ctx.strokeStyle = "#1f2933";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    for (const stroke of strokes.current) {
      if (stroke.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(stroke[0][0], stroke[0][1]);
      for (const [x, y] of stroke.slice(1)) ctx.lineTo(x, y);
      ctx.stroke();
    }
  }

  return (
    <div>
      <canvas
        ref={canvas}
        width={320}
        height={120}
        className="w-full touch-none rounded border border-line bg-white"
        onPointerDown={(e) => {
          drawing.current = true;
          strokes.current.push([pos(e)]);
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          strokes.current[strokes.current.length - 1]?.push(pos(e));
          paint();
        }}
        onPointerUp={() => {
          drawing.current = false;
          const drawn = strokes.current.some((s) => s.length >= 2);
          setEmpty(!drawn);
          setPayload(JSON.stringify({ strokes: strokes.current }));
        }}
      />
      <input type="hidden" name={name} value={payload} />
      <button
        type="button"
        className="mt-2 text-[13px] text-mut underline"
        onClick={() => {
          strokes.current = [];
          paint();
          setEmpty(true);
          setPayload("{\"strokes\":[]}");
        }}
      >
        Clear signature
      </button>
      {empty && <p className="mt-1 text-[13px] text-mut">Sign in the box to record attendance.</p>}
    </div>
  );
}
