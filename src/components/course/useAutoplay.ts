"use client";

import { useSyncExternalStore } from "react";

const KEY = "cannalogic-autoplay";
const listeners = new Set<() => void>();
/** The choice made on this page, for browsers that block storage. */
let choice: boolean | null = null;

function read(): boolean {
  if (choice !== null) return choice;
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function set(on: boolean) {
  choice = on;
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // Storage blocked: the choice lasts until the page is loaded again.
  }
  listeners.forEach((listener) => listener());
}

/** Whether the next lesson starts by itself. On by default; this browser remembers the choice. */
export function useAutoplay(): [on: boolean, set: (on: boolean) => void] {
  return [useSyncExternalStore(subscribe, read, () => true), set];
}
