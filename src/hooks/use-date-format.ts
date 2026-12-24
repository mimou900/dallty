import { format } from "date-fns";

import { dateFnsLocaleFor, useLocale } from "@/lib/i18n";

/** date-fns `format`, with day and month names in the visitor's language. */
export function useDateFormat() {
  const { lang } = useLocale();
  const locale = dateFnsLocaleFor(lang);
  // Arabic has no usual short day or month names: always "الأحد 3 جانفي", never "أحد 3 جان".
  const inFull = (pattern: string) =>
    lang === "ar"
      ? pattern.replace(/(?<!E)E{1,3}(?!E)/g, "EEEE").replace(/(?<!M)MMM(?!M)/g, "MMMM")
      : pattern;
  return (date: Date | number, pattern: string) => format(date, inFull(pattern), { locale });
}
