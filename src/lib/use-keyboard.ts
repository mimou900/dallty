import { useSyncExternalStore } from "react";

/**
 * The phone's on-screen keyboard, told the same way to the whole site.
 * - "closed": nothing to do.
 * - "above": it is open and the page got shorter (Android, see `interactive-widget` in
 *   __root.tsx), so the bottom of the page is right above it.
 * - "over": it is open and drawn over the page (iPhone), so the bottom of the page is hidden.
 */
export type Keyboard = "closed" | "above" | "over";

/** Smaller changes are the address bar coming and going. */
const KEYBOARD = 140;

type Screen = {
  /** The page without a keyboard. */
  tallest: number;
  /** What is left to see now. */
  seen: number;
  /** The page's own height now. */
  page: number;
  typing: boolean;
  zoomed: boolean;
};

export function readKeyboard(screen: Screen, before: Keyboard): Keyboard {
  // Zoomed in with two fingers looks the same as a keyboard.
  if (screen.zoomed) return before;
  if (screen.tallest - screen.seen < KEYBOARD) return "closed";
  // A window made smaller, or a phone turned: only typing opens a keyboard.
  if (before === "closed" && !screen.typing) return "closed";
  return screen.page - screen.seen >= KEYBOARD ? "over" : "above";
}

let now: Keyboard = "closed";
let width = 0;
let tallest = 0;
const listeners = new Set<() => void>();

const isTyping = () => {
  const el = document.activeElement;
  return (
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLElement && el.isContentEditable) ||
    (el instanceof HTMLInputElement && !/^(checkbox|radio|button|submit|file|range)$/.test(el.type))
  );
};

function measure() {
  const view = window.visualViewport;
  if (!view || !window.matchMedia("(pointer: coarse)").matches) return;
  if (window.innerWidth !== width) {
    width = window.innerWidth;
    tallest = 0;
  }
  tallest = Math.max(tallest, window.innerHeight);
  const next = readKeyboard(
    {
      tallest,
      seen: view.height * view.scale,
      page: window.innerHeight,
      typing: isTyping(),
      zoomed: view.scale > 1.01,
    },
    now,
  );
  // Room under a full page, so its last field and its button can be scrolled into sight.
  document.documentElement.style.setProperty(
    "--keyboard",
    next === "over" ? `${Math.round(window.innerHeight - view.height)}px` : "0px",
  );
  if (next === now) return;
  now = next;
  listeners.forEach((tell) => tell());
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) {
    window.visualViewport?.addEventListener("resize", measure);
    window.addEventListener("resize", measure);
    measure();
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    window.visualViewport?.removeEventListener("resize", measure);
    window.removeEventListener("resize", measure);
    now = "closed";
  };
}

export const useKeyboard = (): Keyboard =>
  useSyncExternalStore(
    subscribe,
    () => now,
    () => "closed",
  );
