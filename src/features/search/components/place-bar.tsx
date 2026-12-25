import { useState } from "react";

import { Loader, MapPin, Navigation } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { LocationPickerPanel, placeName } from "@/features/search/components/location-picker-sheet";
import type { useUserLocation } from "@/features/search/use-user-location";
import { centreOf, closestWilayas, wilayaNumber, wilayaOf } from "@/features/search/wilaya-places";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";

/**
 * Where this page thinks the visitor is. A guess is asked, never stated: the internet connection
 * often says the wilaya next door, so the neighbours are one tap away.
 */
export function PlaceBar({
  wilaya,
  sure,
  known,
  around,
  geo,
  onChoose,
}: {
  wilaya: number;
  /** They said so themselves, or their phone did. */
  sure: boolean;
  /** False: we have no idea at all, so nothing is suggested. */
  known: boolean;
  /** Going by their exact position. */
  around: boolean;
  geo: ReturnType<typeof useUserLocation>;
  onChoose: (wilaya: number) => void;
}) {
  const { lang } = useLocale();
  const { t } = useTranslation("marketplace");
  const [open, setOpen] = useState(false);
  const name = (n: number) => placeName(wilayaOf(n), lang);
  const locating = geo.status === "prompting";

  const picker = (
    <ResponsiveSheet open={open} onOpenChange={setOpen} title={t("place_unknown")} tall>
      <LocationPickerPanel
        geo={geo}
        onSelect={(place) => {
          setOpen(false);
          if (place.kind === "place") onChoose(wilayaNumber(place.wilaya) ?? wilaya);
        }}
      />
    </ResponsiveSheet>
  );

  if (sure) {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <p className="flex items-center gap-2 text-lg font-semibold">
          <MapPin aria-hidden weight="fill" className="size-6 text-primary" />
          {around ? t("place_around") : name(wilaya)}
        </p>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="min-h-11 font-semibold underline underline-offset-4"
        >
          {t("place_change")}
        </button>
        {!around && geo.status !== "unsupported" && (
          <button
            type="button"
            disabled={locating}
            onClick={() => void geo.request()}
            className="min-h-11 font-semibold underline underline-offset-4"
          >
            {t("place_mine")}
          </button>
        )}
        {picker}
      </div>
    );
  }

  return (
    <section
      aria-labelledby="place-question"
      className="rounded-4xl bg-secondary p-5 sm:flex sm:items-center sm:justify-between sm:gap-8 sm:p-7"
    >
      <div>
        <h2 id="place-question" className="text-h2 text-balance">
          {known ? t("place_guess", { v1: name(wilaya) }) : t("place_unknown")}
        </h2>
        <p className="mt-1 text-muted-foreground">{t("place_why")}</p>
      </div>
      <div className="mt-4 flex flex-wrap gap-2 sm:mt-0 sm:justify-end">
        {geo.status !== "unsupported" && (
          <Button
            className="w-full sm:w-auto"
            disabled={locating}
            onClick={() => void geo.request()}
          >
            {locating ? <Loader className="animate-spin" /> : <Navigation />}
            {t("place_mine")}
          </Button>
        )}
        {known && (
          <>
            <Button variant="outline" onClick={() => onChoose(wilaya)}>
              {t("place_yes")}
            </Button>
            {closestWilayas(centreOf(wilaya))
              .slice(1, 4)
              .map((n) => (
                <Button key={n} variant="outline" onClick={() => onChoose(n)}>
                  {name(n)}
                </Button>
              ))}
          </>
        )}
        <Button variant="outline" onClick={() => setOpen(true)}>
          {t("place_other")}
        </Button>
      </div>
      {picker}
    </section>
  );
}
