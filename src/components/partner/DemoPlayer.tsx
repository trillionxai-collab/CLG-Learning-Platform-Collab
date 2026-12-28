"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { formatClock } from "@/lib/format";

/** Stands in for the real video in the demo: a still picture whose clock runs. */
export function DemoPlayer({ picture, title, seconds }: { picture: string; title: string; seconds: number }) {
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setTime((t) => Math.min(seconds, t + 0.25)), 250);
    return () => clearInterval(timer);
  }, [playing, seconds]);

  return (
    <button
      type="button"
      aria-label={`${playing ? "Pause" : "Play"} ${title}`}
      onClick={() => setPlaying((p) => !p)}
      className="group absolute inset-0 text-surface"
    >
      <Image src={picture} alt="" fill unoptimized priority className="object-cover" />
      <span
        className={`absolute inset-0 flex items-center justify-center bg-on-surface/20 transition-opacity ${
          playing ? "opacity-0 group-hover:opacity-100" : ""
        }`}
      >
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-on-surface/70">
          <Icon name={playing ? "pause" : "play_arrow"} filled size={40} />
        </span>
      </span>
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-on-surface/70 to-transparent px-3 pb-3 pt-8 text-left text-[13px] font-medium tabular-nums">
        {formatClock(time)} / {formatClock(seconds)}
        <span className="mt-1.5 block h-1 rounded-full bg-surface/40">
          <span className="block h-full rounded-full bg-surface" style={{ width: `${(time / seconds) * 100}%` }} />
        </span>
      </span>
    </button>
  );
}
