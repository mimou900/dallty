import { useMemo, useState } from "react";

import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";

/** Three in a row on a small phone: less room around the words. */
const SELECT =
  "field ps-3! pe-7! bg-size-[1rem]! bg-position-[right_0.5rem_center]! rtl:bg-position-[left_0.5rem_center]!";

const pad = (n: number | string) => String(n).padStart(2, "0");

/** A birthday as three short lists. A calendar would mean scrolling back through decades of
 *  months, and phones each draw it their own way. `value` is "YYYY-MM-DD", or "" until all
 *  three are chosen. */
export function BirthdayField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation("client");
  const { lang } = useLocale();
  const [partial, setPartial] = useState({ y: "", m: "", d: "" });
  const [y, m, d] = value ? value.split("-") : [partial.y, partial.m, partial.d];

  const months = useMemo(() => {
    const names = new Intl.DateTimeFormat(lang === "ar" ? "ar-DZ" : lang, { month: "long" });
    return Array.from({ length: 12 }, (_, i) => names.format(new Date(2000, i, 15)));
  }, [lang]);
  const thisYear = new Date().getFullYear();
  // Until the year is known, February keeps its 29th.
  const daysIn = m ? new Date(Number(y) || 2000, Number(m), 0).getDate() : 31;

  function change(patch: Partial<typeof partial>) {
    const next = { y, m, d, ...patch };
    if (next.m && next.d) {
      const last = new Date(Number(next.y) || 2000, Number(next.m), 0).getDate();
      if (Number(next.d) > last) next.d = pad(last);
    }
    setPartial(next);
    onChange(next.y && next.m && next.d ? `${next.y}-${next.m}-${next.d}` : "");
  }

  return (
    <fieldset>
      <legend className="mb-2 font-semibold">{t("birthday")}</legend>
      <div className="grid grid-cols-[1fr_1.4fr_1.1fr] gap-2 *:min-w-0">
        <select
          aria-label={t("day")}
          autoComplete="bday-day"
          value={d}
          onChange={(e) => change({ d: e.target.value })}
          className={SELECT}
        >
          <option value="">{t("day")}</option>
          {Array.from({ length: daysIn }, (_, i) => (
            <option key={i} value={pad(i + 1)}>
              {i + 1}
            </option>
          ))}
        </select>
        <select
          aria-label={t("month")}
          autoComplete="bday-month"
          value={m}
          onChange={(e) => change({ m: e.target.value })}
          className={SELECT}
        >
          <option value="">{t("month")}</option>
          {months.map((name, i) => (
            <option key={name} value={pad(i + 1)}>
              {name}
            </option>
          ))}
        </select>
        <select
          aria-label={t("birth_year")}
          autoComplete="bday-year"
          value={y}
          onChange={(e) => change({ y: e.target.value })}
          className={SELECT}
        >
          <option value="">{t("birth_year")}</option>
          {Array.from({ length: 100 }, (_, i) => String(thisYear - i)).map((year) => (
            <option key={year}>{year}</option>
          ))}
        </select>
      </div>
    </fieldset>
  );
}
