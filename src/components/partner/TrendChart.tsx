"use client";

import { useState, type KeyboardEvent, type PointerEvent } from "react";

type Point = { label: string; value: number };

/** Round steps for the scale: at most four lines above zero, whole numbers only. */
function scale(max: number): number[] {
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find((s) => max / s <= 4) ?? Math.ceil(max / 4);
  const lines = Math.max(1, Math.ceil(max / step));
  return Array.from({ length: lines + 1 }, (_, i) => i * step);
}

/** One line over time. Point at it, or use the arrow keys, to read a day. */
export function TrendChart({ name, points }: { name: string; points: Point[] }) {
  const [at, setAt] = useState<number | null>(null);
  const ticks = scale(Math.max(...points.map((p) => p.value), 1));
  const top = ticks[ticks.length - 1];
  const last = points.length - 1;
  const x = (i: number) => (i / last) * 100;
  const y = (value: number) => 100 - (value / top) * 100;
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i)} ${y(p.value)}`).join(" ");
  const shown = at === null ? null : points[at];

  function onPointer(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    setAt(Math.min(last, Math.max(0, Math.round(((event.clientX - box.left) / box.width) * last))));
  }
  function onKey(event: KeyboardEvent) {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!move) return;
    event.preventDefault();
    setAt((now) => Math.min(last, Math.max(0, (now ?? last) + move)));
  }

  return (
    <figure className="px-3 pt-gutter-lg md:px-gutter-sm">
      <div className="flex gap-3">
        <div
          role="group"
          tabIndex={0}
          aria-label={`${name} over time. Use the left and right arrow keys to read each point.`}
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={() => setAt(null)}
          onKeyDown={onKey}
          onBlur={() => setAt(null)}
          className="relative h-44 min-w-0 flex-1 touch-pan-y rounded-sm outline-offset-8 md:h-60"
        >
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute inset-x-0 h-px bg-outline-variant"
              style={{ top: `${y(tick)}%` }}
            />
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 h-full w-full overflow-visible text-primary">
            <path d={`${line} L100 100 L0 100 Z`} fill="currentColor" fillOpacity="0.1" />
            <path d={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {shown && at !== null && (
            <>
              <span className="pointer-events-none absolute inset-y-0 w-px bg-outline" style={{ left: `${x(at)}%` }} />
              <span
                className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary ring-2 ring-surface"
                style={{ left: `${x(at)}%`, top: `${y(shown.value)}%` }}
              />
              <span
                role="status"
                className="pointer-events-none absolute -top-3 z-10 flex flex-col whitespace-nowrap rounded bg-surface px-3 py-gutter-sm shadow-[0_2px_10px_rgb(0_0_0/0.18)]"
                style={{ left: `${x(at)}%`, transform: `translateX(${x(at) > 50 ? "calc(-100% - 12px)" : "12px"})` }}
              >
                <span className="text-title-md font-normal text-on-surface">
                  {name}: <b>{shown.value}</b>
                </span>
                <span className="text-body-sm text-on-surface-variant">{shown.label}</span>
              </span>
            </>
          )}
        </div>
        <div aria-hidden="true" className="relative w-6 text-body-sm tabular-nums text-on-surface-variant">
          {ticks.map((tick) => (
            <span key={tick} className="absolute -translate-y-1/2" style={{ top: `${y(tick)}%` }}>
              {tick}
            </span>
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="mr-9 mt-gutter-sm flex justify-between text-body-sm text-on-surface-variant">
        {[0, Math.round(last / 2), last].map((i) => (
          <span key={i}>{points[i].label.replace("Week of ", "")}</span>
        ))}
      </div>
      <table className="sr-only">
        <caption>{name}</caption>
        <tbody>
          {points.map((p) => (
            <tr key={p.label}>
              <th scope="row">{p.label}</th>
              <td>{p.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
