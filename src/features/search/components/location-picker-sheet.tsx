import { useMemo, useState } from "react";
import { ArrowLeft, ChevronRight, Loader, Navigation, Search } from "@/components/icons";

import { provincesFor, type City, type Province } from "@/features/search/arab-cities";
import type { useUserLocation } from "@/features/search/use-user-location";
import { useLocale, type Lang } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { busiestAreas } from "@/features/search/busiest-areas";
import { useLiveBusinesses } from "@/features/business/use-live-businesses";
import { foldText } from "@/features/search/fold-text";

export type LocationSelection =
  | { kind: "current" }
  /** `commune` is empty when the whole wilaya was chosen. */
  | { kind: "place"; wilaya: string; wilayaAr: string; commune: string; communeAr: string };

type Geo = ReturnType<typeof useUserLocation>;

function place(w: Province, c?: City): LocationSelection {
  return {
    kind: "place",
    wilaya: w.en,
    wilayaAr: w.ar,
    commune: c?.en ?? "",
    communeAr: c?.ar ?? "",
  };
}

const rowClass =
  "flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-2 text-start hover:bg-secondary";

/** Stored names are the French spellings used in Algeria, except the capital,
 *  which is stored as "Algiers". */
export function placeName(x: { en: string; ar: string }, lang: Lang) {
  if (lang === "ar") return x.ar;
  return lang === "fr" && x.en === "Algiers" ? "Alger" : x.en;
}

/**
 * "Where": current location, or type a wilaya or commune and tap it. One list,
 * one search box; a wilaya with communes opens a second level where the whole
 * wilaya is the first choice.
 */
export function LocationPickerPanel({
  geo,
  onSelect,
  autoFocus,
}: {
  geo: Geo;
  onSelect: (selection: LocationSelection) => void;
  autoFocus?: boolean;
}) {
  const { lang } = useLocale();
  const { t } = useTranslation("marketplace");
  const [query, setQuery] = useState("");
  const [wilaya, setWilaya] = useState<Province | null>(null);
  const [requesting, setRequesting] = useState(false);

  const { data: salons } = useLiveBusinesses();
  const areas = useMemo(() => busiestAreas(salons ?? []), [salons]);

  const name = (x: { en: string; ar: string }) => placeName(x, lang);

  const wilayas = useMemo(
    () => [...provincesFor("DZ")].sort((a, b) => a.en.localeCompare(b.en)),
    [],
  );
  const q = foldText(query);
  const wilayaHits = useMemo(
    () =>
      q
        ? wilayas.filter(
            (w) => foldText(`${w.en} ${placeName(w, "fr")}`).includes(q) || w.ar.includes(q),
          )
        : wilayas,
    [wilayas, q],
  );
  const communeHits = useMemo(() => {
    if (q.length < 2) return [];
    return wilayas
      .flatMap((w) => w.cities.map((c) => ({ w, c })))
      .filter(({ c }) => foldText(`${c.en} ${placeName(c, "fr")}`).includes(q) || c.ar.includes(q))
      .slice(0, 12);
  }, [wilayas, q]);

  async function pickCurrent() {
    setRequesting(true);
    try {
      if (await geo.request()) onSelect({ kind: "current" });
    } finally {
      setRequesting(false);
    }
  }

  if (wilaya) {
    return (
      <div>
        <button
          type="button"
          onClick={() => setWilaya(null)}
          className="flex min-h-11 items-center gap-2 rounded-xl pe-3 font-semibold hover:bg-secondary"
        >
          <ArrowLeft aria-hidden className="size-5 rtl:rotate-180" />
          {name(wilaya)}
        </button>
        <ul className="mt-1">
          <li>
            <button type="button" onClick={() => onSelect(place(wilaya))} className={rowClass}>
              <span className="font-semibold">{t("location_all_of", { name: name(wilaya) })}</span>
            </button>
          </li>
          {wilaya.cities.map((c) => (
            <li key={c.en}>
              <button type="button" onClick={() => onSelect(place(wilaya, c))} className={rowClass}>
                {name(c)}
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div>
      <div className="relative">
        <Search
          aria-hidden
          className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
        />
        <input
          type="search"
          value={query}
          maxLength={80}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("location_search_placeholder")}
          aria-label={t("location_search_placeholder")}
          autoFocus={autoFocus}
          className="field ps-11"
        />
      </div>

      {!q && (
        <>
          <button
            type="button"
            onClick={() => void pickCurrent()}
            disabled={requesting}
            className="mt-2 flex min-h-12 w-full items-center gap-3 rounded-xl px-2 text-start font-semibold text-foreground hover:bg-secondary disabled:opacity-60"
          >
            {requesting ? (
              <Loader aria-hidden className="size-5 animate-spin" />
            ) : (
              <Navigation aria-hidden className="size-5" />
            )}
            {t("location_use_current")}
          </button>
          {geo.status === "denied" && (
            <p role="status" className="px-2 pb-1 text-sm text-muted-foreground">
              {t("location_blocked")}
            </p>
          )}
        </>
      )}

      {!q && areas.length > 1 && (
        <>
          <h3 className="px-2 pb-2 pt-4 font-semibold">{t("where_salons")}</h3>
          <ul className="grid grid-cols-2 gap-2 pb-3">
            {areas.map((area) => (
              <li key={area.name}>
                <button
                  type="button"
                  onClick={() =>
                    onSelect({
                      kind: "place",
                      wilaya: area.state,
                      wilayaAr: wilayas.find((w) => w.en === area.state)?.ar ?? area.state,
                      commune: area.name,
                      communeAr: area.nameAr,
                    })
                  }
                  className="flex size-full items-center gap-3 rounded-2xl border p-2 text-start hover:bg-secondary"
                >
                  <img
                    src={area.image}
                    alt=""
                    loading="lazy"
                    className="size-12 shrink-0 rounded-xl object-cover"
                  />
                  <span className="min-w-0">
                    <span className="block font-semibold leading-tight">
                      {lang === "ar" ? area.nameAr : area.name}
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      {area.count === 1 ? t("areas_one") : t("areas_many", { v1: area.count })}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <ul className="mt-1">
        {wilayaHits.map((w) => (
          <li key={w.en}>
            <button
              type="button"
              onClick={() => (w.cities.length > 0 ? setWilaya(w) : onSelect(place(w)))}
              className={rowClass}
            >
              {name(w)}
              {w.cities.length > 0 && (
                <ChevronRight
                  aria-hidden
                  className="size-5 shrink-0 text-muted-foreground rtl:rotate-180"
                />
              )}
            </button>
          </li>
        ))}
        {communeHits.map(({ w, c }) => (
          <li key={`${w.en}-${c.en}`}>
            <button type="button" onClick={() => onSelect(place(w, c))} className={rowClass}>
              <span className="min-w-0 truncate">
                {name(c)}
                <span className="text-muted-foreground"> · {name(w)}</span>
              </span>
            </button>
          </li>
        ))}
        {wilayaHits.length + communeHits.length === 0 && (
          <li className="px-2 py-6 text-center text-muted-foreground">
            {t("location_no_wilaya_match")}
          </li>
        )}
      </ul>
    </div>
  );
}
