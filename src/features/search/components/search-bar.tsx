import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Search, X } from "@/components/icons";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { Button } from "@/components/ui/button";
import {
  ServiceSearchPanel,
  type ServiceSelection,
} from "@/features/search/components/service-search-sheet";
import {
  LocationPickerPanel,
  placeName,
  type LocationSelection,
} from "@/features/search/components/location-picker-sheet";
import type { useUserLocation } from "@/features/search/use-user-location";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";

export type SearchSelection = {
  service: ServiceSelection | null;
  location: LocationSelection | null;
};

export const EMPTY_SELECTION: SearchSelection = { service: null, location: null };

const STEPS = ["what", "where"] as const;
type Step = (typeof STEPS)[number];

const RECENTS_KEY = "dallty.search.recents";

function readRecents(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(RECENTS_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function pushRecent(term: string) {
  try {
    const next = [term, ...readRecents().filter((r) => r !== term)].slice(0, 5);
    window.localStorage.setItem(RECENTS_KEY, JSON.stringify(next));
  } catch {
    // Private mode or full storage: recents are a nicety, never an error.
  }
}

function useStepLabels(value: SearchSelection): Record<Step, string | null> {
  const { lang } = useLocale();
  const { t } = useTranslation("marketplace");
  const { service, location } = value;

  return {
    what: service ? (service.kind === "category" ? service.label : service.value) : null,
    where: !location
      ? null
      : location.kind === "current"
        ? t("location_use_current_label")
        : location.commune
          ? placeName({ en: location.commune, ar: location.communeAr }, lang)
          : placeName({ en: location.wilaya, ar: location.wilayaAr }, lang),
  };
}

/**
 * The one search control of the app, used by the homepage and /search.
 * Desktop: two segments with anchored panels. Phones and tablets: a single
 * pill that opens one sheet holding the same two steps: choosing a service
 * moves on to the place, choosing a place runs the search.
 */
export function SearchBar({
  value,
  geo,
  onSearch,
  here,
  variant = "hero",
}: {
  value: SearchSelection;
  geo: ReturnType<typeof useUserLocation>;
  onSearch: (selection: SearchSelection) => void;
  /** Where we search when they do not say: never the whole country. */
  here?: string;
  variant?: "hero" | "compact";
}) {
  const { t } = useTranslation("marketplace");
  const navigate = useNavigate();
  const [draft, setDraft] = useState(value);
  const [query, setQuery] = useState("");
  const [popover, setPopover] = useState<Step | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [step, setStep] = useState<Step>("what");
  const [recents, setRecents] = useState<string[]>([]);

  // The URL is the source of truth on /search: back/forward, or clearing a
  // filter elsewhere, must show up here.
  const valueKey = JSON.stringify(value);
  useEffect(() => {
    setDraft(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valueKey]);
  useEffect(() => {
    if (sheetOpen || popover === "what") {
      setRecents(readRecents());
      setQuery(draft.service?.kind === "query" ? draft.service.value : "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheetOpen, popover]);

  const labels = useStepLabels(draft);
  const committed = useStepLabels(value);
  const names: Record<Step, string> = {
    what: t("search_what"),
    where: t("search_where"),
  };
  const placeholders: Record<Step, string> = {
    what: t("search_any_service"),
    where: here ?? t("search_where"),
  };

  function submit(selection: SearchSelection) {
    if (selection.service?.kind === "query") pushRecent(selection.service.value);
    setPopover(null);
    setSheetOpen(false);
    onSearch(selection);
  }

  /** `next` is the step to move to, or null when there is nothing left to ask. */
  function pick(patch: Partial<SearchSelection>, next: Step | null) {
    const updated = { ...draft, ...patch };
    setDraft(updated);
    if (sheetOpen) {
      if (next) setStep(next);
      else submit(updated);
    } else if (variant === "compact") {
      // On the results page a choice applies straight away.
      submit(updated);
    } else {
      setPopover(next);
    }
  }

  function openSheet() {
    setStep("what");
    setSheetOpen(true);
  }

  const panel = (which: Step, autoFocus: boolean) => {
    if (which === "what") {
      return (
        <ServiceSearchPanel
          query={query}
          onQueryChange={setQuery}
          recents={recents}
          autoFocus={autoFocus}
          onSelect={(service) => pick({ service }, "where")}
          onSelectBusiness={(slug) => {
            setPopover(null);
            setSheetOpen(false);
            void navigate({ to: "/business/$businessSlug", params: { businessSlug: slug } });
          }}
        />
      );
    }
    return (
      <LocationPickerPanel
        geo={geo}
        autoFocus={autoFocus}
        onSelect={(location) => pick({ location }, null)}
      />
    );
  };

  const clearKey = { what: "service", where: "location" } as const;
  const hero = variant === "hero";

  return (
    <>
      {/* Phones and tablets */}
      <button
        type="button"
        onClick={openSheet}
        aria-haspopup="dialog"
        className={`flex w-full min-w-0 items-center gap-3 rounded-full bg-card text-start text-foreground lg:hidden ${
          hero ? "min-h-15 ps-5 pe-1.5 shadow-elevation-high" : "min-h-12 border px-4"
        }`}
      >
        {!hero && <Search aria-hidden className="size-5 shrink-0 text-foreground" />}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold leading-tight">
            {committed.what ?? t("search_prompt")}
          </span>
          <span className="block truncate text-sm text-muted-foreground">
            {committed.where ?? placeholders.where}
          </span>
        </span>
        {hero && (
          <span
            aria-hidden
            className="grid size-12 shrink-0 place-items-center rounded-full bg-lime text-lime-foreground"
          >
            <Search className="size-5" />
          </span>
        )}
      </button>

      {/* Desktop */}
      <div
        role="group"
        aria-label={t("search_btn")}
        className={`hidden w-full min-w-0 items-stretch rounded-full bg-card text-foreground lg:flex ${
          hero ? "p-2 shadow-elevation-high" : "border p-1"
        }`}
      >
        {STEPS.map((s) => (
          <div
            key={s}
            className={`relative flex min-w-0 flex-1 items-center rounded-full transition-colors ${
              popover === s ? "bg-secondary" : "hover:bg-secondary/60"
            }`}
          >
            <Popover open={popover === s} onOpenChange={(open) => setPopover(open ? s : null)}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className={`min-w-0 flex-1 rounded-full text-start ${
                    hero ? "min-h-14 px-6" : "min-h-10 px-4"
                  }`}
                >
                  <span className={hero ? "block text-sm text-muted-foreground" : "sr-only"}>
                    {names[s]}
                  </span>
                  <span
                    className={`block truncate ${
                      labels[s] ? "font-semibold" : hero ? "font-medium" : "text-muted-foreground"
                    }`}
                  >
                    {labels[s] ?? placeholders[s]}
                  </span>
                </button>
              </PopoverTrigger>
              <PopoverContent
                align="start"
                sideOffset={hero ? 16 : 12}
                collisionPadding={16}
                className="max-h-[min(32rem,var(--radix-popover-content-available-height))] w-[25rem] overflow-y-auto overscroll-contain rounded-4xl p-4"
              >
                {panel(s, true)}
              </PopoverContent>
            </Popover>
            {labels[s] && (
              <button
                type="button"
                onClick={() => pick({ [clearKey[s]]: null }, null)}
                aria-label={t("clear_field_aria", { field: names[s] })}
                className="me-2 grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-card hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
        ))}
        {hero && (
          <Button
            variant="lime"
            onClick={() => submit(draft)}
            className="ms-2 h-auto rounded-full px-8 text-base"
          >
            {t("search_btn")}
          </Button>
        )}
      </div>

      <ResponsiveSheet
        open={sheetOpen}
        onOpenChange={(open) => {
          setSheetOpen(open);
          if (!open) setDraft(value);
        }}
        title={t("search_btn")}
        tall
        bodyClassName="bg-secondary"
        footer={
          <div className="flex gap-3">
            <Button
              variant="ghost"
              size="lg"
              onClick={() => {
                setDraft(EMPTY_SELECTION);
                setQuery("");
                setStep("what");
              }}
            >
              {t("clear_btn")}
            </Button>
            <Button
              variant="lime"
              size="lg"
              className="flex-1"
              onClick={() => {
                const typed = query.trim();
                submit(
                  step === "what" && typed && !draft.service
                    ? { ...draft, service: { kind: "query", value: typed } }
                    : draft,
                );
              }}
            >
              {t("search_btn")}
            </Button>
          </div>
        }
      >
        <div className="space-y-3 pb-6 pt-1">
          {STEPS.map((s) =>
            step === s ? (
              <section key={s} aria-label={names[s]} className="rounded-3xl border bg-card p-4">
                <h2 className="mb-3 text-h2">{names[s]}</h2>
                {panel(s, false)}
              </section>
            ) : (
              <button
                key={s}
                type="button"
                onClick={() => setStep(s)}
                className="flex min-h-16 w-full items-center justify-between gap-4 rounded-3xl border bg-card px-5 text-start"
              >
                <span className="text-muted-foreground">{names[s]}</span>
                <span className="min-w-0 truncate text-lg font-semibold">
                  {labels[s] ?? placeholders[s]}
                </span>
              </button>
            ),
          )}
        </div>
      </ResponsiveSheet>
    </>
  );
}
