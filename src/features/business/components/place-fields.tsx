import { useMemo } from "react";

import { asOptions, SelectField } from "@/components/shared/select-field";
import { citiesFor, provinceOfCity, provincesFor } from "@/features/search/arab-cities";
import { placeName } from "@/features/search/components/location-picker-sheet";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";

export type SalonPlace = { city: string; district: string; area: string; area_ar: string };

/**
 * Wilaya, then commune: two short lists, in the reader's language. A salon keeps its wilaya as
 * `district` (and, the way people write it, as `city`), and its commune as `area`.
 */
export function PlaceFields({
  countryCode,
  value,
  required = false,
  onChange,
}: {
  countryCode: string;
  value: { city?: string | null; district?: string | null; area?: string | null };
  required?: boolean;
  onChange: (place: SalonPlace) => void;
}) {
  const { t } = useTranslation("desk");
  const { lang } = useLocale();
  const provinces = provincesFor(countryCode);
  const city = value.city ?? "";
  const wilaya =
    value.district && provinces.some((p) => p.en === value.district)
      ? value.district
      : provinceOfCity(countryCode, city);
  const communes = useMemo(() => citiesFor(countryCode, wilaya), [countryCode, wilaya]);
  // Salons made before the two lists wrote their commune as the city.
  const commune = communes.find((c) => c.en === value.area) ?? communes.find((c) => c.en === city);

  if (countryCode !== "DZ")
    return (
      <SelectField
        label={t("new_city")}
        required={required}
        value={city}
        onChange={(next) => onChange({ city: next, district: "", area: next, area_ar: "" })}
        options={asOptions(citiesFor(countryCode).map((c) => c.en))}
        search
        allowOther
        className="h-14 text-lg"
      />
    );

  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-3">
      <SelectField
        label={t("place_wilaya")}
        required={required}
        value={wilaya}
        onChange={(next) => {
          const p = provinces.find((x) => x.en === next)!;
          onChange({ city: placeName(p, "fr"), district: next, area: "", area_ar: "" });
        }}
        options={provinces.map((p, i) => ({
          value: p.en,
          label: `${String(i + 1).padStart(2, "0")} · ${placeName(p, lang)}`,
          short: placeName(p, lang),
        }))}
        search
        className="h-14 text-lg"
      />
      <SelectField
        label={t("place_commune")}
        required={required}
        value={commune?.en ?? ""}
        disabled={!wilaya}
        onChange={(next) => {
          const p = provinces.find((x) => x.en === wilaya)!;
          const c = communes.find((x) => x.en === next)!;
          onChange({ city: placeName(p, "fr"), district: wilaya, area: c.en, area_ar: c.ar });
        }}
        options={communes.map((c) => ({ value: c.en, label: placeName(c, lang) }))}
        search
        className="h-14 text-lg"
      />
    </div>
  );
}
