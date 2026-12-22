import { useEffect, useState, type ReactNode } from "react";
import {
  Accessibility,
  Baby,
  Car,
  Check,
  Coffee,
  Hotel,
  Home,
  MapPin,
  Paw,
  Sparkles,
  Star,
  Tag,
  Wifi,
  Man,
  Woman,
  type Icon,
} from "@/components/icons";

import { IconTile } from "@/components/dallty/tiles";
import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { cn } from "@/lib/utils";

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

const AMENITY_ICON: Record<(typeof AMENITY_KEYS)[number], Icon> = {
  wifi: Wifi,
  parking: Car,
  coffee: Coffee,
  wheelchair: Accessibility,
  pet_friendly: Paw,
  home_service: Home,
  hotel_service: Hotel,
  kids: Baby,
};

/** A square to tap: an icon and a word. Tap again to undo. */
function Tile({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  /** An icon, or a short sign such as "$$". */
  icon: Icon | string;
  children: ReactNode;
}) {
  const Sign = icon;
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "press relative flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl border-2 p-2 text-center text-sm font-semibold leading-tight",
        active ? "border-primary bg-primary-surface" : "bg-card hover:border-primary/50",
      )}
    >
      {typeof Sign === "string" ? (
        <span aria-hidden className="grid h-8 place-items-center text-xl">
          {Sign}
        </span>
      ) : (
        <Sign weight={active ? "fill" : "regular"} className="size-8" />
      )}
      <span className="text-balance">{children}</span>
      {active && (
        <span className="absolute end-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-primary text-primary-foreground">
          <Check aria-hidden className="size-3.5" weight="bold" />
        </span>
      )}
    </button>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-3 font-sans text-lg font-semibold">{title}</h3>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{children}</div>
    </section>
  );
}

function FilterBody({
  draft,
  setDraft,
}: {
  draft: FilterState;
  setDraft: (f: FilterState) => void;
}) {
  const { t } = useTranslation("marketplace");
  const set = (patch: Partial<FilterState>) => setDraft({ ...draft, ...patch });

  return (
    <div className="space-y-7 pb-4">
      <button
        type="button"
        role="switch"
        aria-checked={draft.offers}
        onClick={() => set({ offers: !draft.offers })}
        className={cn(
          "press flex min-h-18 w-full items-center gap-3 rounded-2xl border-2 p-3 text-start text-lg font-semibold",
          draft.offers ? "border-primary bg-primary-surface" : "bg-card",
        )}
      >
        <IconTile icon={Tag} />
        <span className="flex-1">{t("filter_has_offers")}</span>
        <span
          aria-hidden
          className={cn(
            "flex h-8 w-14 shrink-0 items-center rounded-full p-1",
            draft.offers ? "justify-end bg-primary" : "bg-muted-foreground/40",
          )}
        >
          <span className="size-6 rounded-full bg-white" />
        </span>
      </button>

      <Group title={t("filter_sort_label")}>
        {(
          [
            ["best-match", "sort_best_match", Sparkles],
            ["nearest", "sort_nearest", MapPin],
            ["top-rated", "sort_top_rated", Star],
          ] as const
        ).map(([value, label, icon]) => (
          <Tile
            key={value}
            active={draft.sort === value}
            onClick={() => set({ sort: value })}
            icon={icon}
          >
            {t(label)}
          </Tile>
        ))}
      </Group>

      <Group title={t("filter_price_label")}>
        {(
          [
            ["$", "price_low"],
            ["$$", "price_mid"],
            ["$$$", "price_high"],
          ] as const
        ).map(([tier, label]) => (
          <Tile
            key={tier}
            active={draft.price === tier}
            onClick={() => set({ price: draft.price === tier ? "" : tier })}
            icon={tier}
          >
            {t(label)}
          </Tile>
        ))}
      </Group>

      <Group title={t("filter_gender_label")}>
        <Tile
          active={draft.gender === "women"}
          onClick={() => set({ gender: draft.gender === "women" ? "all" : "women" })}
          icon={Woman}
        >
          {t("filter_gender_women")}
        </Tile>
        <Tile
          active={draft.gender === "men"}
          onClick={() => set({ gender: draft.gender === "men" ? "all" : "men" })}
          icon={Man}
        >
          {t("filter_gender_men")}
        </Tile>
      </Group>

      <Group title={t("filter_amenities_label")}>
        {AMENITY_KEYS.map((key) => (
          <Tile
            key={key}
            active={draft.amenities.includes(key)}
            onClick={() =>
              set({
                amenities: draft.amenities.includes(key)
                  ? draft.amenities.filter((a) => a !== key)
                  : [...draft.amenities, key],
              })
            }
            icon={AMENITY_ICON[key]}
          >
            {t(AMENITY_LABEL_KEY[key])}
          </Tile>
        ))}
      </Group>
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
