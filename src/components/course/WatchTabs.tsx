"use client";

import { useState, type ReactNode } from "react";

/** "Playlist" / "Resources (N)" switch for the watch page sidebar. */
export function WatchTabs({
  playlist,
  resources,
  resourceCount,
}: {
  playlist: ReactNode;
  resources: ReactNode;
  resourceCount: number;
}) {
  const [tab, setTab] = useState<"playlist" | "resources">("playlist");
  const tabs = [
    { id: "playlist", label: "Playlist" },
    { id: "resources", label: `Resources (${resourceCount})` },
  ] as const;

  return (
    <div className="overflow-hidden rounded-md border border-outline-variant">
      <div className="flex flex-col gap-gutter-sm border-b border-outline-variant bg-surface-container-low px-gutter-md py-gutter-sm">
        <div
          role="tablist"
          aria-label="Course sidebar tabs"
          className="grid grid-cols-2 gap-gutter-xs rounded-full bg-surface-container p-gutter-xs"
        >
          {tabs.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`watch-tab-${id}`}
              aria-selected={tab === id}
              aria-controls={`watch-panel-${id}`}
              onClick={() => setTab(id)}
              className={`rounded-full px-gutter-sm py-gutter-xs text-center font-label text-label-md tabular-nums transition-colors duration-state-change ease-state-change ${
                tab === id ? "bg-surface text-on-surface" : "text-on-surface-variant"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div
        role="tabpanel"
        id="watch-panel-playlist"
        aria-labelledby="watch-tab-playlist"
        hidden={tab !== "playlist"}
      >
        {playlist}
      </div>
      <div
        role="tabpanel"
        id="watch-panel-resources"
        aria-labelledby="watch-tab-resources"
        hidden={tab !== "resources"}
      >
        {resources}
      </div>
    </div>
  );
}
