"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Persisted sidebar collapse state. The source keeps it in a zustand `persist`
 * store (`localStorage["bioagent-sidebar"] = {"state":{"isCollapsed":false},
 * "version":0}`); same shape here under a HOUSE key. Read through
 * `useSyncExternalStore` so the server (and hydration) render the expanded
 * sidebar and the client then switches to the stored value without a mismatch.
 */
const KEY = "house-sidebar";
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? JSON.parse(raw)?.state?.isCollapsed === true : false;
  } catch {
    return false;
  }
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

function write(isCollapsed: boolean) {
  try {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ state: { isCollapsed }, version: 0 }),
    );
  } catch {
    // Storage unavailable (private mode, quota): the in-memory notify below
    // still updates this tab for the session.
  }
  listeners.forEach((l) => l());
}

export function useSidebarCollapsed(): readonly [boolean, (next: boolean) => void] {
  const collapsed = useSyncExternalStore(subscribe, read, () => false);
  const setCollapsed = useCallback((next: boolean) => write(next), []);
  return [collapsed, setCollapsed] as const;
}
