import { useMemo, useState } from "react";

import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { asOptions, SelectField } from "@/components/shared/select-field";

/** Three in a row on a small phone: less room around the words. */
const SELECT = "gap-1 px-2.5 [&>svg]:size-4";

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
      <div className="grid grid-cols-[1fr_1.35fr_1.2fr] gap-2 *:min-w-0">
        <SelectField
          hideLabel
          label={t("day")}
          placeholder={t("day")}
          value={d}
          onChange={(d) => change({ d })}
          options={Array.from({ length: daysIn }, (_, i) => ({
            value: pad(i + 1),
            label: String(i + 1),
          }))}
          className={SELECT}
        />
        <SelectField
          hideLabel
          label={t("month")}
          placeholder={t("month")}
          value={m}
          onChange={(m) => change({ m })}
          options={months.map((label, i) => ({ value: pad(i + 1), label }))}
          className={SELECT}
        />
        <SelectField
          hideLabel
          label={t("birth_year")}
          placeholder={t("birth_year")}
          value={y}
          onChange={(y) => change({ y })}
          options={asOptions(Array.from({ length: 100 }, (_, i) => String(thisYear - i)))}
          search
          numeric
          className={SELECT}
        />
      </div>
    </fieldset>
  );
}
