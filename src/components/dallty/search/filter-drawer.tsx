import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { useCatalogLabels } from "@/lib/catalog-labels";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { BUSINESS_TYPES } from "@/lib/business-schema";

export type SortKey = "best-match" | "nearest" | "top-rated";
export type PriceTier = "" | "$" | "$$" | "$$$";
export type GenderFilter = "all" | "women" | "men";

export type FilterState = {
  sort: SortKey;
  price: PriceTier;
  gender: GenderFilter;
  amenities: string[];
  offers: boolean;
  shopType: string;
};

export const EMPTY_FILTERS: FilterState = {
  sort: "best-match",
  price: "",
  gender: "all",
  amenities: [],
  offers: false,
  shopType: "",
};

/** Excludes `women_only`/`men_only` — those two values power the separate
 *  "Type de prestation" group above, not the amenities list (Search
 *  redesign §8's gender-restriction reality check: they're two of the same
 *  free-text `amenities` array, not a distinct column, so they're the same
 *  underlying filter split into two UI groups). "Group bookings" has no
 *  real backend field anywhere in the schema (confirmed during planning) —
 *  deliberately not offered as a checkbox here rather than shipping a
 *  control that can never do anything. */
const AMENITY_KEYS = [
  "wifi",
  "parking",
  "coffee",
  "wheelchair",
  "pet_friendly",
  "home_service",
  "hotel_service",
  "kids",
] as const;

const AMENITY_LABEL_KEY: Record<(typeof AMENITY_KEYS)[number], NamespaceKeyMap["marketplace"]> = {
  wifi: "amenity_wifi",
  parking: "amenity_parking",
  coffee: "amenity_coffee",
  wheelchair: "amenity_wheelchair",
  pet_friendly: "amenity_pet_friendly",
  home_service: "amenity_home_service",
  hotel_service: "amenity_hotel_service",
  kids: "amenity_kids",
};

function Pill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`min-h-11 rounded-full border px-4 font-semibold transition-colors duration-150 ${
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "bg-card hover:border-primary/50"
      }`}
    >
      {children}
    </button>
  );
}

function GroupLabel({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-3 font-sans font-semibold">{children}</h3>;
}

function FilterBody({
  draft,
  setDraft,
}: {
  draft: FilterState;
  setDraft: (f: FilterState) => void;
}) {
  const { shopType } = useCatalogLabels();
  const { t } = useTranslation("marketplace");

  function toggleAmenity(key: string) {
    setDraft({
      ...draft,
      amenities: draft.amenities.includes(key)
        ? draft.amenities.filter((a) => a !== key)
        : [...draft.amenities, key],
    });
  }

  return (
    <div className="divide-y pb-4">
      <div className="pb-5">
        <GroupLabel>{t("filter_sort_label")}</GroupLabel>
        <div className="flex flex-wrap gap-2">
          <Pill
            active={draft.sort === "best-match"}
            onClick={() => setDraft({ ...draft, sort: "best-match" })}
          >
            {t("sort_best_match")}
          </Pill>
          <Pill
            active={draft.sort === "nearest"}
            onClick={() => setDraft({ ...draft, sort: "nearest" })}
          >
            {t("sort_nearest")}
          </Pill>
          <Pill
            active={draft.sort === "top-rated"}
            onClick={() => setDraft({ ...draft, sort: "top-rated" })}
          >
            {t("sort_top_rated")}
          </Pill>
        </div>
      </div>

      <div className="py-5">
        <GroupLabel>{t("filter_price_label")}</GroupLabel>
        <div className="flex flex-wrap gap-2">
          <Pill active={draft.price === ""} onClick={() => setDraft({ ...draft, price: "" })}>
            {t("filter_price_any")}
          </Pill>
          {(["$", "$$", "$$$"] as const).map((tier) => (
            <Pill
              key={tier}
              active={draft.price === tier}
              onClick={() => setDraft({ ...draft, price: tier })}
            >
              {t("filter_price_up_to", { tier })}
            </Pill>
          ))}
        </div>
      </div>

      <div className="py-5">
        <GroupLabel>{t("filter_shop_type_label")}</GroupLabel>
        <div className="flex flex-wrap gap-2">
          <Pill active={draft.shopType === ""} onClick={() => setDraft({ ...draft, shopType: "" })}>
            {t("filter_all_shop_types")}
          </Pill>
          {BUSINESS_TYPES.map((type) => (
            <Pill
              key={type}
              active={draft.shopType === type}
              onClick={() => setDraft({ ...draft, shopType: type })}
            >
              {shopType(type)}
            </Pill>
          ))}
        </div>
      </div>

      <div className="py-5">
        <GroupLabel>{t("filter_gender_label")}</GroupLabel>
        <div className="flex flex-wrap gap-2">
          <Pill
            active={draft.gender === "all"}
            onClick={() => setDraft({ ...draft, gender: "all" })}
          >
            {t("filter_gender_all")}
          </Pill>
          <Pill
            active={draft.gender === "women"}
            onClick={() => setDraft({ ...draft, gender: "women" })}
          >
            {t("filter_gender_women")}
          </Pill>
          <Pill
            active={draft.gender === "men"}
            onClick={() => setDraft({ ...draft, gender: "men" })}
          >
            {t("filter_gender_men")}
          </Pill>
        </div>
      </div>

      <div className="py-5">
        <GroupLabel>{t("filter_amenities_label")}</GroupLabel>
        <div className="flex flex-wrap gap-2">
          {AMENITY_KEYS.map((key) => (
            <Pill
              key={key}
              active={draft.amenities.includes(key)}
              onClick={() => toggleAmenity(key)}
            >
              {t(AMENITY_LABEL_KEY[key])}
            </Pill>
          ))}
        </div>
      </div>

      <div className="pt-5">
        <GroupLabel>{t("filter_booking_options_label")}</GroupLabel>
        <Pill active={draft.offers} onClick={() => setDraft({ ...draft, offers: !draft.offers })}>
          {t("filter_has_offers")}
        </Pill>
      </div>
    </div>
  );
}

/** Filters. A draft until Apply, so nothing jumps while choosing. */
export function FilterDrawer({
  open,
  initial,
  onClose,
  onApply,
}: {
  open: boolean;
  initial: FilterState;
  onClose: () => void;
  onApply: (filters: FilterState) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const { t } = useTranslation("marketplace");

  useEffect(() => {
    if (open) setDraft(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const activeCount =
    (draft.sort !== "best-match" ? 1 : 0) +
    (draft.price ? 1 : 0) +
    (draft.shopType ? 1 : 0) +
    (draft.gender !== "all" ? 1 : 0) +
    draft.amenities.length +
    (draft.offers ? 1 : 0);

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={t("filters_title")}
      className="max-w-xl"
      footer={
        <div className="flex gap-3">
          <Button variant="ghost" size="lg" onClick={() => setDraft(EMPTY_FILTERS)}>
            {t("filter_clear_all")}
          </Button>
          <Button variant="lime" size="lg" className="flex-1" onClick={() => onApply(draft)}>
            {t("filter_apply")}
            {activeCount > 0 ? ` (${activeCount})` : ""}
          </Button>
        </div>
      }
    >
      <FilterBody draft={draft} setDraft={setDraft} />
    </ResponsiveSheet>
  );
}
