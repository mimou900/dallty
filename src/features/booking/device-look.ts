/**
 * The few things every browser on a phone or computer says the same way: its screen, its
 * processor and its time zone. No names, no lists of fonts, nothing hidden. It helps notice
 * someone who changes browser to keep taking times (see booking-limits.server.ts).
 */
export function deviceLook(): string {
  const { width, height, colorDepth } = window.screen;
  return [
    // Turning the phone must not make it another one.
    Math.min(width, height),
    Math.max(width, height),
    colorDepth,
    navigator.hardwareConcurrency,
    navigator.maxTouchPoints,
    Intl.DateTimeFormat().resolvedOptions().timeZone,
  ].join("|");
}
