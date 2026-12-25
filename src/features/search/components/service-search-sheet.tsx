import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { History, Search } from "@/components/icons";

import { categoryName, useCategories } from "@/lib/reference-data";
import { useBusinessGalleries } from "@/features/business/use-business-galleries";
import { mapSearchRowToLiveBusiness } from "@/features/business/use-live-businesses";
import { searchBusinesses } from "@/features/search/api/marketplace-search.functions";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { PropImage, propForCategory } from "@/components/shared/prop-image";
import { foldText } from "@/features/search/fold-text";

export type ServiceSelection =
  { kind: "category"; value: string; label: string } | { kind: "query"; value: string };

/**
 * "What": pick a category in one tap, or type. Suggestions are real categories
 * and real businesses only. The backend has no cross-business list of single
 * services, so the panel never pretends to know one.
 */
export function ServiceSearchPanel({
  query,
  onQueryChange,
  onSelect,
  onSelectBusiness,
  recents = [],
  autoFocus,
}: {
  query: string;
  onQueryChange: (q: string) => void;
  onSelect: (selection: ServiceSelection) => void;
  onSelectBusiness: (slug: string) => void;
  recents?: string[];
  autoFocus?: boolean;
}) {
  const { lang } = useLocale();
  const { t } = useTranslation("marketplace");
  const categories = useCategories();
  const term = query.trim();
  // Asked once they stop typing, not at every letter.
  const [settled, setSettled] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSettled(term), 350);
    return () => clearTimeout(timer);
  }, [term]);
  const search = useServerFn(searchBusinesses);
  const { data: named } = useQuery({
    queryKey: ["salons-named", settled],
    enabled: settled.length > 1,
    staleTime: 2 * 60 * 1000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { results } = await search({ data: { countryCode: "DZ", query: settled, limit: 12 } });
      return results.map(mapSearchRowToLiveBusiness);
    },
  });

  const matchingCategories = useMemo(() => {
    const all = categories.data ?? [];
    const q = foldText(term);
    if (!q) return all;
    return all.filter((c) =>
      [c.default_name, categoryName(c, lang), ...Object.values(c.translations)].some((n) =>
        foldText(n).includes(q),
      ),
    );
  }, [categories.data, term, lang]);

  const matchingBusinesses = useMemo(() => {
    const q = foldText(term);
    if (!q) return [];
    return (named ?? [])
      .filter((b) => foldText(b.en.name).includes(q) || foldText(b.ar.name).includes(q))
      .slice(0, 6);
  }, [named, term]);

  const galleries = useBusinessGalleries(matchingBusinesses.map((b) => b.id));

  return (
    <div>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (term) onSelect({ kind: "query", value: term });
        }}
      >
        <div className="relative">
          <Search
            aria-hidden
            className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="search"
            enterKeyHint="search"
            value={query}
            maxLength={120}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={t("search_service_placeholder")}
            aria-label={t("search_service_placeholder")}
            autoFocus={autoFocus}
            className="field ps-11"
          />
        </div>
      </form>

      {term && (
        <button
          type="button"
          onClick={() => onSelect({ kind: "query", value: term })}
          className="mt-2 flex min-h-12 w-full items-center gap-3 rounded-xl px-2 text-start font-semibold hover:bg-secondary"
        >
          <Search aria-hidden className="size-5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 truncate">{t("search_for_term", { term })}</span>
        </button>
      )}

      {matchingBusinesses.length > 0 && (
        <ul className="mt-1">
          {matchingBusinesses.map((b) => (
            <li key={b.id}>
              <button
                type="button"
                onClick={() => onSelectBusiness(b.slug)}
                className="flex w-full items-center gap-3 rounded-xl p-2 text-start hover:bg-secondary"
              >
                <img
                  src={galleries.photoOf(b.id, b.image)}
                  alt=""
                  className="size-12 shrink-0 rounded-lg object-cover"
                />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">
                    {lang === "ar" ? b.ar.name : b.en.name}
                  </span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {[b.businessType, b.city].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {!term && recents.length > 0 && (
        <ul className="mt-3" aria-label={t("mobile_search_recents")}>
          {recents.slice(0, 3).map((r) => (
            <li key={r}>
              <button
                type="button"
                onClick={() => onSelect({ kind: "query", value: r })}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl px-2 text-start hover:bg-secondary"
              >
                <History aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                <span className="truncate">{r}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {matchingCategories.length > 0 && (
        <ul className="mt-3 grid grid-cols-2 gap-1 min-[400px]:grid-cols-3">
          {matchingCategories.map((cat) => (
            <li key={cat.id}>
              <button
                type="button"
                onClick={() =>
                  onSelect({
                    kind: "category",
                    value: cat.default_name,
                    label: categoryName(cat, lang),
                  })
                }
                className="flex h-full w-full flex-col items-center gap-1 rounded-2xl px-1 py-2.5 text-center text-sm font-semibold hover:bg-secondary"
              >
                <PropImage name={propForCategory(cat.default_name)} className="size-14" />
                <span className="text-balance leading-tight">{categoryName(cat, lang)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
