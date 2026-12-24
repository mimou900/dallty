import { useCallback, useEffect, useRef, useState } from "react";

type AutosaveState = "idle" | "saving" | "saved" | "failed";

/**
 * Saves changes by themselves, shortly after the last one and one save at a time. Leaving the
 * page or putting the phone away saves at once what is still waiting, and a failed save keeps
 * its changes for the next try.
 */
export function useAutosave<Patch extends object>(
  save: (patch: Patch) => Promise<void>,
  wait = 700,
) {
  const [state, setState] = useState<AutosaveState>("idle");
  const waiting = useRef<Patch | null>(null);
  const running = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(save);
  latest.current = save;

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (running.current || !waiting.current) return;
    running.current = true;
    let failed = false;
    while (waiting.current && !failed) {
      const patch: Patch = waiting.current;
      waiting.current = null;
      try {
        await latest.current(patch);
      } catch {
        failed = true;
        waiting.current = { ...patch, ...(waiting.current as Patch | null) };
      }
    }
    running.current = false;
    setState(failed ? "failed" : "saved");
  }, []);

  const queue = useCallback(
    (patch: Patch) => {
      waiting.current = { ...waiting.current, ...patch } as Patch;
      setState("saving");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), wait);
    },
    [flush, wait],
  );

  useEffect(() => {
    const hidden = () => document.visibilityState === "hidden" && void flush();
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      void flush();
    };
  }, [flush]);

  return { state, queue, retry: () => void flush() };
}
