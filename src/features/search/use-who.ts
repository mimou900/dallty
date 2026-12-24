import { useSyncExternalStore } from "react";

import type { Who } from "@/features/business/audience";

/** "For women" or "for men", chosen once and kept on this device for the whole site. */
const KEY = "dallty.who";
const listeners = new Set<() => void>();
/** Works without storage too (private browsing): then only until the page is closed. */
let current: Who | undefined;

/** The choice itself, for an effect: during the first paint `useWho` still says "all". */
export function rememberedWho(): Who {
  if (current === undefined) {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {
      // No storage: nothing was kept.
    }
    current = saved === "women" || saved === "men" ? saved : "all";
  }
  return current;
}

export function rememberWho(who: Who) {
  current = who;
  try {
    localStorage.setItem(KEY, who);
  } catch {
    // Kept in memory only.
  }
  listeners.forEach((tell) => tell());
}

export function useWho(): Who {
  return useSyncExternalStore(
    (tell) => {
      listeners.add(tell);
      return () => listeners.delete(tell);
    },
    rememberedWho,
    () => "all",
  );
}
