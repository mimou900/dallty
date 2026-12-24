import { useLocale, type Lang } from "@/lib/i18n";

/** ar-DZ keeps the digits people read on their own phone and money. */
const TAG: Record<Lang, string> = { en: "en-GB", fr: "fr-FR", ar: "ar-DZ" };

/** `yyyy-MM-dd` in the device's own day, the value a date input wants. */
export function dayKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function dayFromKey(key: string) {
  return new Date(`${key}T00:00:00`);
}

/** Arabic has no usual short day or month names, so they are always written out. */
function inFull(options: Intl.DateTimeFormatOptions, lang: Lang): Intl.DateTimeFormatOptions {
  if (lang !== "ar") return options;
  return {
    ...options,
    ...(options.weekday && { weekday: "long" }),
    ...(options.month && { month: "long" }),
  };
}

/** Dates in the reader's language, times always on 24 hours. */
export function useDeskDate() {
  const { lang } = useLocale();
  const show = (d: Date | string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(TAG[lang], inFull(options, lang)).format(
      typeof d === "string" ? new Date(d) : d,
    );
  return {
    time: (d: Date | string) =>
      show(d, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", numberingSystem: "latn" }),
    day: (d: Date | string) => show(d, { weekday: "long", day: "numeric", month: "long" }),
    shortDay: (d: Date | string) => show(d, { weekday: "short", day: "numeric", month: "short" }),
    /** "24 – 26 Dec". */
    dates: (from: Date, to: Date) =>
      new Intl.DateTimeFormat(
        TAG[lang],
        inFull({ day: "numeric", month: "short" }, lang),
      ).formatRange(from, to),
    month: (d: Date) => show(d, { month: "long", year: "numeric" }),
    weekday: (d: Date | string, width: "short" | "long" = "long") => show(d, { weekday: width }),
  };
}

/** Every half hour of the day, `HH:mm`. */
export const HALF_HOURS = Array.from(
  { length: 48 },
  (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`,
);

/** The times to offer in a list. The day starts at 06:00, so the usual hours come first
 *  and the night comes last. A time already saved is always in it. */
export function timeList(value = "") {
  const all = !value || HALF_HOURS.includes(value) ? HALF_HOURS : [...HALF_HOURS, value].sort();
  return [...all.filter((v) => v >= "06:00"), ...all.filter((v) => v < "06:00")];
}
