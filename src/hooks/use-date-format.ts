import { format } from "date-fns";

import { dateFnsLocaleFor, useLocale } from "@/lib/i18n";

/** date-fns `format`, with day and month names in the visitor's language. */
export function useDateFormat() {
  const { lang } = useLocale();
  const locale = dateFnsLocaleFor(lang);
  return (date: Date | number, pattern: string) => format(date, pattern, { locale });
}
